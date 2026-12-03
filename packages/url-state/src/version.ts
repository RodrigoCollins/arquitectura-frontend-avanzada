import { UrlDefinitionError } from './errors';
import type { Kind, ValueOf } from './kinds';

/** The fields of one version: a query key and the kind of its value. */
export type Fields = Readonly<Record<string, Kind<unknown>>>;

export type FieldsState<F extends Fields> = { readonly [K in keyof F]: ValueOf<F[K]> };

/** One released shape of a URL. A released version is never edited: a change is a new version. */
export interface UrlVersion<F extends Fields = Fields> {
  readonly version: number;
  readonly fields: F;
  readonly defaults: FieldsState<F>;
  /** How a state of the version before becomes a state of this one. None in version 1. */
  readonly migrate?: {
    readonly from: UrlVersion;
    // `never` erases the parameter: the codec only calls it with a state of `from`.
    readonly up: (state: never) => unknown;
  };
}

export type StateOf<V> = V extends UrlVersion<infer F> ? FieldsState<F> : never;

/** Short kebab-case: a key is typed by people and read in logs. `v` holds the version. */
const KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
const MAX_KEY_LENGTH = 16;
export const VERSION_KEY = 'v';
export const MAX_VERSION = 999;

export function defaultsOf<F extends Fields>(fields: F): FieldsState<F> {
  const state: Record<string, unknown> = {};
  for (const [key, kind] of Object.entries(fields)) state[key] = kind.default;
  return Object.freeze(state) as FieldsState<F>;
}

/** The canonical text of each field of a state: how two states are compared. */
export function textsOf(fields: Fields, state: Readonly<Record<string, unknown>>): string[] {
  return Object.entries(fields).map(([key, kind]) => `${key}=${kind.format(state[key])}`);
}

/**
 * A state of `fields` built from what a migration returned, or `null` when it is not one. Only the
 * declared keys are read, each once, and each value is canonical.
 */
export function stateFrom<F extends Fields>(fields: F, value: unknown): FieldsState<F> | null {
  if (typeof value !== 'object' || value === null) return null;
  const state: Record<string, unknown> = {};
  for (const [key, kind] of Object.entries(fields)) {
    const field: unknown = (value as Record<string, unknown>)[key];
    if (!kind.accepts(field)) return null;
    state[key] = kind.canonical(field);
  }
  return Object.freeze(state) as FieldsState<F>;
}

export function defineUrlVersion<const F extends Fields>(spec: {
  readonly version: 1;
  readonly fields: F;
}): UrlVersion<F>;
export function defineUrlVersion<const F extends Fields, P extends Fields>(spec: {
  readonly version: number;
  readonly fields: F;
  readonly migrate: {
    readonly from: UrlVersion<P>;
    readonly up: (state: FieldsState<P>) => FieldsState<F>;
  };
}): UrlVersion<F>;
export function defineUrlVersion(spec: {
  readonly version: number;
  readonly fields: Fields;
  readonly migrate?: { readonly from: UrlVersion; readonly up: (state: never) => unknown };
}): UrlVersion {
  const { version, fields, migrate } = spec;
  if (!Number.isInteger(version) || version < 1 || version > MAX_VERSION) {
    throw new UrlDefinitionError('INVALID_VERSION', `${version} is not an integer from 1 to 999`);
  }
  const keys = Object.keys(fields);
  if (keys.length === 0) throw new UrlDefinitionError('INVALID_KEY', 'a version has a field');
  for (const key of keys) {
    if (key === VERSION_KEY || key.length > MAX_KEY_LENGTH || !KEY.test(key)) {
      throw new UrlDefinitionError(
        'INVALID_KEY',
        `"${key}" is not a kebab-case key of at most ${MAX_KEY_LENGTH} characters other than "v"`,
      );
    }
  }
  const defaults = defaultsOf(fields);
  if (version === 1 && migrate !== undefined) {
    throw new UrlDefinitionError('INVALID_MIGRATION', 'version 1 migrates from nothing');
  }
  if (version > 1) {
    if (migrate === undefined || migrate.from.version !== version - 1) {
      throw new UrlDefinitionError(
        'INVALID_MIGRATION',
        `version ${version} migrates from version ${version - 1}`,
      );
    }
    // The empty URL is every version's defaults: links written before keep their meaning only
    // if the migration of the old defaults is the new defaults.
    const up = migrate.up as (state: unknown) => unknown;
    const migrated = stateFrom(fields, up(migrate.from.defaults));
    if (migrated === null) {
      throw new UrlDefinitionError(
        'INVALID_MIGRATION',
        `version ${version}: the migration of the defaults is not a state of this version`,
      );
    }
    const expected = textsOf(fields, defaults).join('&');
    const actual = textsOf(fields, migrated).join('&');
    if (actual !== expected) {
      throw new UrlDefinitionError(
        'DEFAULTS_DRIFT',
        `version ${version}: an empty query read as a link of version ${version - 1} means ${actual}, and version ${version} writes ${expected} as an empty query. A default never changes; give the new meaning a value of its own`,
      );
    }
  }
  return Object.freeze({
    version,
    fields: Object.freeze({ ...fields }),
    defaults,
    ...(migrate === undefined ? {} : { migrate: Object.freeze({ ...migrate }) }),
  });
}
