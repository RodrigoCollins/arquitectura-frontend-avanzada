import fc from 'fast-check';
import type { Kind } from '../kinds';
import type { Fields, FieldsState, UrlVersion } from '../version';

/** Any value of a kind, canonical or not (a set in any order): what a caller may pass `encode`. */
export function kindValueOf(kind: Kind<unknown>): fc.Arbitrary<unknown> {
  const description = kind.description;
  if (description.kind === 'choice') return fc.constantFrom(...description.values);
  // An item a token or a set accepts: the kind checks what the pattern alone does not (length,
  // unreserved characters).
  const valid = (text: string) => kind.accepts(description.kind === 'token' ? text : [text]);
  const item = fc
    .stringMatching(new RegExp(description.pattern), { maxLength: description.maxLength })
    .filter((text) => text !== '' && valid(text));
  if (description.kind === 'token') return fc.oneof(fc.constant(''), item);
  return fc.uniqueArray(item, { maxLength: description.maxItems });
}

/** Any state of a version. */
export function stateOf<F extends Fields>(version: UrlVersion<F>): fc.Arbitrary<FieldsState<F>> {
  const record: Record<string, fc.Arbitrary<unknown>> = {};
  for (const [key, kind] of Object.entries(version.fields)) record[key] = kindValueOf(kind);
  return fc.record(record) as unknown as fc.Arbitrary<FieldsState<F>>;
}

/**
 * Any text a visitor can put after `?`: noise, the codec's own keys with any value, repeated
 * keys, escapes (valid or broken), `+` and the version key.
 */
export function queryOf(version: UrlVersion): fc.Arbitrary<string> {
  const keys = ['v', ...Object.keys(version.fields), '__proto__', 'utm_source'];
  // A valid id with every character escaped: decoding must happen before the kind reads it.
  const escaped = fc
    .stringMatching(/^[a-z0-9-]{1,12}$/)
    .map((text) => [...text].map((char) => `%${char.charCodeAt(0).toString(16)}`).join(''));
  const part = fc.oneof(
    fc.string({ maxLength: 12 }),
    fc.constantFrom('%', '%E0%A4%A', '%2C', '+', ',', '%00', '1', '2', '999'),
    fc.stringMatching(/^[a-z0-9-]{0,12}$/),
    escaped,
  );
  const pair = fc
    .tuple(fc.oneof(fc.constantFrom(...keys), part), fc.array(part, { maxLength: 3 }))
    .map(([key, values]) => `${key}=${values.join(',')}`);
  return fc
    .tuple(fc.constantFrom('', '?'), fc.array(fc.oneof(pair, part), { maxLength: 40 }))
    .map(([mark, pairs]) => mark + pairs.join('&'));
}
