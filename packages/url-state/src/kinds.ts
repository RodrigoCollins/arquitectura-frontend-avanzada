import { UrlDefinitionError } from './errors';

/**
 * The characters a query value may hold without escaping (RFC 3986, section 2.3: ALPHA, DIGIT,
 * "-", ".", "_", "~"). Every value a kind writes is made of them, so the canonical text of a value
 * is the value itself, and its length is known before anyone writes a URL.
 */
const UNRESERVED = /^[A-Za-z0-9._~-]*$/;
const MAX_VALUE_LENGTH = 64;
const MAX_ITEMS = 32;

/** A kind as plain data: what a released snapshot pins and a reviewer reads. */
export type KindDescription =
  | { readonly kind: 'choice'; readonly values: readonly string[]; readonly default: string }
  | { readonly kind: 'token'; readonly pattern: string; readonly maxLength: number }
  | {
      readonly kind: 'token-set';
      readonly pattern: string;
      readonly maxLength: number;
      readonly maxItems: number;
    };

/** How one query parameter reads and writes its value. */
export interface Kind<T> {
  readonly default: T;
  /** The longest text `format` can return. */
  readonly maxLength: number;
  readonly description: KindDescription;
  /** The value a decoded parameter holds, or `undefined` when it holds none of this kind. */
  parse(raw: string): T | undefined;
  /** The canonical text of a value: one value, one text. */
  format(value: T): string;
  /** Whether `value` is a value of this kind (a state to encode, the output of a migration). */
  accepts(value: unknown): value is T;
  /** The canonical form of a value: what `parse(format(value))` returns. */
  canonical(value: T): T;
}

export type ValueOf<K> = K extends Kind<infer T> ? T : never;

const fail = (code: 'INVALID_VALUE' | 'INVALID_PATTERN' | 'INVALID_LIMIT', message: string) => {
  throw new UrlDefinitionError(code, message);
};

/**
 * A pattern has no flags: with `g` or `y`, `test` moves `lastIndex` and the same value passes and
 * fails on alternate calls, and any flag changes what the pattern accepts while the released
 * description pins only its source. It is anchored with `^` and `$` for the reader; the value is
 * tested against `^(?:source)$` anyway, so `/^a|b$/` cannot accept `axyz`.
 */
function anchored(pattern: RegExp): RegExp {
  if (pattern.flags !== '') {
    fail('INVALID_PATTERN', `/${pattern.source}/${pattern.flags} has flags: drop them`);
  }
  if (!pattern.source.startsWith('^') || !pattern.source.endsWith('$')) {
    fail('INVALID_PATTERN', `/${pattern.source}/ must be anchored with ^ and $`);
  }
  return new RegExp(`^(?:${pattern.source})$`);
}

function checkLimit(name: string, value: number, max: number): void {
  if (!Number.isInteger(value) || value < 1 || value > max) {
    fail('INVALID_LIMIT', `${name} must be an integer from 1 to ${max}, not ${value}`);
  }
}

/** One of a closed list of values. */
export function choice<const V extends string>(values: readonly V[], fallback: V): Kind<V> {
  if (values.length === 0) fail('INVALID_VALUE', 'a choice lists at least one value');
  for (const value of values) {
    if (value === '' || value.length > MAX_VALUE_LENGTH || !UNRESERVED.test(value)) {
      fail(
        'INVALID_VALUE',
        `"${value}" is not 1 to 64 unreserved characters (A-Z a-z 0-9 - . _ ~)`,
      );
    }
  }
  if (new Set(values).size !== values.length) {
    throw new UrlDefinitionError('DUPLICATE_VALUE', `[${values.join(', ')}] repeats a value`);
  }
  if (!values.includes(fallback)) {
    throw new UrlDefinitionError('INVALID_DEFAULT', `"${fallback}" is not one of its values`);
  }
  const list: readonly string[] = Object.freeze([...values]);
  const accepts = (value: unknown): value is V => typeof value === 'string' && list.includes(value);
  return Object.freeze({
    default: fallback,
    maxLength: Math.max(...list.map((value) => value.length)),
    description: Object.freeze({ kind: 'choice', values: list, default: fallback }),
    parse: (raw: string) => (accepts(raw) ? raw : undefined),
    format: (value: V) => value,
    accepts,
    canonical: (value: V) => value,
  });
}

function tokenTest(pattern: RegExp, maxLength: number): (value: string) => boolean {
  const whole = anchored(pattern);
  return (value) => value.length <= maxLength && UNRESERVED.test(value) && whole.test(value);
}

/** One string of a pattern, at most `maxLength` long; the empty string is none, the default. */
export function token(spec: {
  readonly pattern: RegExp;
  readonly maxLength: number;
}): Kind<string> {
  checkLimit('maxLength', spec.maxLength, MAX_VALUE_LENGTH);
  const valid = tokenTest(spec.pattern, spec.maxLength);
  const accepts = (value: unknown): value is string =>
    typeof value === 'string' && (value === '' || valid(value));
  return Object.freeze({
    default: '',
    maxLength: spec.maxLength,
    description: Object.freeze({
      kind: 'token',
      pattern: spec.pattern.source,
      maxLength: spec.maxLength,
    }),
    parse: (raw: string) => (accepts(raw) ? raw : undefined),
    format: (value: string) => value,
    accepts,
    canonical: (value: string) => value,
  });
}

/**
 * A set of strings of a pattern, written as a comma-separated list in code unit order and
 * without repeats; none is the default. Order and repeats in a URL carry no meaning.
 */
export function tokenSet(spec: {
  readonly pattern: RegExp;
  readonly maxLength: number;
  readonly maxItems: number;
}): Kind<readonly string[]> {
  checkLimit('maxLength', spec.maxLength, MAX_VALUE_LENGTH);
  checkLimit('maxItems', spec.maxItems, MAX_ITEMS);
  // An item is never empty: `a,,b` and a trailing comma are not lists this kind writes.
  const tokenOf = tokenTest(spec.pattern, spec.maxLength);
  const valid = (item: unknown): item is string =>
    typeof item === 'string' && item !== '' && tokenOf(item);
  const canonical = (items: readonly string[]): readonly string[] =>
    Object.freeze([...new Set(items)].sort());
  const maxLength = spec.maxItems * spec.maxLength + spec.maxItems - 1;
  return Object.freeze({
    default: Object.freeze([]),
    maxLength,
    description: Object.freeze({
      kind: 'token-set',
      pattern: spec.pattern.source,
      maxLength: spec.maxLength,
      maxItems: spec.maxItems,
    }),
    parse(raw: string) {
      if (raw === '') return Object.freeze([]);
      // The length first: a list of any size is never split.
      if (raw.length > maxLength) return undefined;
      const items = raw.split(',');
      if (!items.every(valid)) return undefined;
      const set = canonical(items);
      return set.length > spec.maxItems ? undefined : set;
    },
    format: (value: readonly string[]) => canonical(value).join(','),
    accepts(value: unknown): value is readonly string[] {
      if (!Array.isArray(value) || value.length > spec.maxItems) return false;
      // By index, never `every`: `every` skips the hole of `[, 'a']`, which would write `a,`.
      for (let index = 0; index < value.length; index += 1) {
        if (!Object.hasOwn(value, index) || !valid(value[index])) return false;
      }
      return new Set(value).size === value.length;
    },
    canonical,
  });
}
