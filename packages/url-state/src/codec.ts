import { UrlDefinitionError, UrlStateError } from './errors';
import type { KindDescription } from './kinds';
import { type Fields, type FieldsState, stateFrom, type UrlVersion, VERSION_KEY } from './version';

/** The longest query a decoder reads. Anything longer is the defaults, never parsed. */
export const MAX_INPUT_LENGTH = 2048;
/** The most `&`-separated pieces a decoder reads. */
export const MAX_PARAMS = 32;
const DEFAULT_MAX_LENGTH = 1024;
const VERSION_TEXT = /^[1-9][0-9]{0,2}$/;

/** What a decoder noticed. A param is named only when it is a key of the version: a key is input. */
export type UrlIssue =
  | { readonly code: 'TOO_LONG' | 'TOO_MANY_PARAMS' | 'MALFORMED' | 'UNKNOWN_VERSION' }
  | { readonly code: 'UNKNOWN_PARAM' | 'MIGRATION_FAILED' }
  | { readonly code: 'DUPLICATE_PARAM'; readonly param: string }
  | { readonly code: 'INVALID_VALUE'; readonly param: string };

export interface Decoded<S> {
  /** Always a valid state of the latest version: the defaults where the link said nothing usable. */
  readonly state: S;
  /** The version the link was written in; `null` when it could not be placed in one. */
  readonly version: number | null;
  /** The query of `state` as the codec writes it, without `?`: the link to show and share. */
  readonly canonical: string;
  readonly issues: readonly UrlIssue[];
}

export interface VersionDescription {
  readonly version: number;
  readonly fields: Readonly<Record<string, KindDescription>>;
}

export interface UrlCodec<F extends Fields> {
  /** The latest version: the only one the codec writes. */
  readonly version: number;
  /** Every version it reads, oldest first. */
  readonly versions: readonly UrlVersion[];
  /** The longest query `encode` can return. */
  readonly maxLength: number;
  readonly defaults: FieldsState<F>;
  /** The canonical query of a state, without `?`; the empty string for the defaults. */
  encode(state: FieldsState<F>): string;
  /** Reads any query, with or without `?`. Never throws: what it cannot use becomes an issue. */
  decode(search: string): Decoded<FieldsState<F>>;
  /** Every version, oldest first, as plain data: what a released snapshot pins. */
  describe(): readonly VersionDescription[];
}

/** The versions a latest one reaches through its migrations, oldest first. */
function chainOf(latest: UrlVersion): readonly UrlVersion[] {
  const chain: UrlVersion[] = [];
  // Each version names the one before it, so the chain ends at version 1 (`defineUrlVersion`).
  for (let current: UrlVersion | undefined = latest; current; current = current.migrate?.from) {
    chain.unshift(current);
  }
  return Object.freeze(chain);
}

/** The canonical query of a state of `version`: version 1 had no `v`, so it writes none. */
export function formatQuery(version: UrlVersion, state: Readonly<Record<string, unknown>>): string {
  const pieces: string[] = [];
  for (const [key, kind] of Object.entries(version.fields)) {
    // Read once: a getter cannot answer one value to the check and another to `format`.
    const value = state[key];
    if (!kind.accepts(value)) {
      throw new UrlStateError(`INVALID_STATE: ${key} is not a value of version ${version.version}`);
    }
    const text = kind.format(value);
    if (text !== kind.format(kind.default)) pieces.push(`${key}=${text}`);
  }
  if (pieces.length === 0) return '';
  return version.version === 1
    ? pieces.join('&')
    : [`${VERSION_KEY}=${version.version}`, ...pieces].join('&');
}

type Params = Map<string, string[]>;

/** `+` is a space in a form-encoded query (a GET form writes one); `%XX` are UTF-8 bytes. */
function decodePart(part: string): string | null {
  try {
    return decodeURIComponent(part.replaceAll('+', ' '));
  } catch {
    return null;
  }
}

/**
 * The parameters of a query and the pieces it dropped, or the one issue that makes it unreadable
 * as a whole. Empty pieces (`a=1&&b=2`) count towards `MAX_PARAMS` and are skipped.
 */
function readQuery(search: unknown): { params: Params; issues: UrlIssue[] } | UrlIssue {
  if (typeof search !== 'string') return { code: 'MALFORMED' };
  const text = search.startsWith('?') ? search.slice(1) : search;
  // Both limits before any work that grows with the input.
  if (text.length > MAX_INPUT_LENGTH) return { code: 'TOO_LONG' };
  const pieces = text === '' ? [] : text.split('&');
  if (pieces.length > MAX_PARAMS) return { code: 'TOO_MANY_PARAMS' };
  const params: Params = new Map();
  const issues: UrlIssue[] = [];
  for (const piece of pieces) {
    if (piece === '') continue;
    const equals = piece.indexOf('=');
    const key = decodePart(equals === -1 ? piece : piece.slice(0, equals));
    const value = decodePart(equals === -1 ? '' : piece.slice(equals + 1));
    // A broken escape (`100%`, often in a parameter of someone else) drops its piece only.
    if (key === null || value === null) issues.push({ code: 'MALFORMED' });
    else params.set(key, [...(params.get(key) ?? []), value]);
  }
  return { params, issues };
}

/** Reads the query version a link was written in: no `v` is version 1, which had none. */
function versionOf(params: Params, latest: number): number | UrlIssue {
  const values = params.get(VERSION_KEY);
  params.delete(VERSION_KEY);
  if (values === undefined) return 1;
  const [text] = values;
  if (values.length !== 1 || text === undefined || !VERSION_TEXT.test(text)) {
    return { code: 'UNKNOWN_VERSION' };
  }
  const version = Number(text);
  return version > latest ? { code: 'UNKNOWN_VERSION' } : version;
}

export function createUrlCodec<F extends Fields>(
  latest: UrlVersion<F>,
  options: { readonly maxLength?: number } = {},
): UrlCodec<F> {
  const chain = chainOf(latest);
  chain.forEach(({ version }, index) => {
    if (version !== index + 1) {
      throw new UrlDefinitionError(
        'INVALID_MIGRATION',
        `the versions must count from 1 through their migrations, and version ${version} is number ${index + 1}`,
      );
    }
  });
  const limit = options.maxLength ?? DEFAULT_MAX_LENGTH;
  // What it writes, it must read: no limit over the decoder's, no more pieces than it reads.
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_INPUT_LENGTH) {
    throw new UrlDefinitionError(
      'INVALID_LIMIT',
      `maxLength ${limit} is not an integer from 1 to ${MAX_INPUT_LENGTH}, the longest query decode reads`,
    );
  }
  const fields = Object.entries(latest.fields);
  if (fields.length + 1 > MAX_PARAMS) {
    throw new UrlDefinitionError(
      'TOO_MANY_PARAMS',
      `version ${latest.version} has ${fields.length} fields; with v, a query holds at most ${MAX_PARAMS} pieces`,
    );
  }
  const maxLength =
    (latest.version === 1 ? -1 : `${VERSION_KEY}=${latest.version}`.length) +
    fields.reduce((sum, [key, kind]) => sum + 1 + key.length + 1 + kind.maxLength, 0);
  if (maxLength > limit) {
    throw new UrlDefinitionError(
      'TOO_LONG',
      `version ${latest.version} can write a query of ${maxLength} characters, over its limit of ${limit}`,
    );
  }

  const encode = (state: FieldsState<F>) => formatQuery(latest, state);
  const fallback = (version: number | null, issues: readonly UrlIssue[]) =>
    Object.freeze({
      state: latest.defaults,
      version,
      canonical: '',
      issues: Object.freeze(issues),
    });

  const decode = (search: string): Decoded<FieldsState<F>> => {
    const query = readQuery(search);
    if (!('params' in query)) return fallback(null, [query]);
    const { params, issues } = query;
    const version = versionOf(params, latest.version);
    if (typeof version !== 'number') return fallback(null, [...issues, version]);
    const written = chain[version - 1] as UrlVersion;
    const read: Record<string, unknown> = {};
    for (const [key, kind] of Object.entries(written.fields)) {
      const values = params.get(key);
      params.delete(key);
      const parsed = values?.length === 1 ? kind.parse(values[0] as string) : undefined;
      if (values !== undefined && values.length > 1)
        issues.push({ code: 'DUPLICATE_PARAM', param: key });
      else if (values !== undefined && parsed === undefined)
        issues.push({ code: 'INVALID_VALUE', param: key });
      read[key] = parsed === undefined ? kind.default : parsed;
    }
    for (const _ of params.keys()) issues.push({ code: 'UNKNOWN_PARAM' });
    let state: Readonly<Record<string, unknown>> | null = read;
    // What a migration answers is untrusted down to its getters: a throw anywhere, in `up` or
    // in reading its answer, is MIGRATION_FAILED, never an exception out of `decode`.
    try {
      for (const next of chain.slice(version)) {
        const up = next.migrate?.up as ((state: unknown) => unknown) | undefined;
        state = up === undefined ? null : stateFrom(next.fields, up(state));
        if (state === null) break;
      }
    } catch {
      state = null;
    }
    const final = state === null ? null : stateFrom(latest.fields, state);
    if (final === null) return fallback(version, [...issues, { code: 'MIGRATION_FAILED' }]);
    return Object.freeze({
      state: final,
      version,
      canonical: encode(final),
      issues: Object.freeze(issues),
    });
  };

  return Object.freeze({
    version: latest.version,
    versions: chain,
    maxLength,
    defaults: latest.defaults,
    encode,
    decode,
    describe: () =>
      chain.map(({ version, fields: kinds }) => ({
        version,
        fields: Object.fromEntries(
          Object.entries(kinds).map(([key, kind]) => [key, kind.description]),
        ),
      })),
  });
}
