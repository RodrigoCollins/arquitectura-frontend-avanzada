import type { StandardSchemaV1 } from '@standard-schema/spec';

/** The props a block renders with: the OUTPUT of its schema (after defaults and transforms). */
export type Props<S extends StandardSchemaV1> = StandardSchemaV1.InferOutput<S>;

/** The props a stored document carries: the INPUT of its schema (before defaults and transforms). */
export type RawProps<S extends StandardSchemaV1> = StandardSchemaV1.InferInput<S>;

/** The type reserved for the audited fallback. No block may use it. */
export const FALLBACK_TYPE = '~fallback';

/** Block types are kebab-case identifiers, so they are safe as directory names and tool names. */
const BLOCK_TYPE_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/**
 * LLM APIs cap tool names at 64 characters and a block is offered as the tool `block_<type>`
 * (`toolNameOf`), so a type has at most 64 - 6 characters.
 */
export const MAX_BLOCK_TYPE_LENGTH = 58;

/**
 * How long a block's loaded data may be served from a cache. The names are the preset profiles
 * of Next.js `cacheLife` (16.x); the registry only carries the name, the renderer applies it.
 */
export type CacheLifeProfile = 'seconds' | 'minutes' | 'hours' | 'days' | 'weeks' | 'max';

/**
 * The cache strategy of a block with a loader. `tags` names the data the block read (for example
 * `product:SKU-1`), so a change to that data can invalidate it; the renderer adds the tag of the
 * block instance (`blockTag(id)`) on top. A tag never starts with `block:`, which is reserved.
 */
export interface BlockCache<P> {
  readonly tags: (props: P) => readonly string[];
  readonly life: CacheLifeProfile;
}

/**
 * A server-side data loader: the props of the block in, serializable data out. `context` carries
 * the ports the loader needs (a catalog, a CMS client); the app supplies them, the registry never
 * imports an adapter.
 */
export type BlockLoader<P> = (props: P, context: never) => Promise<unknown>;

/** One published version of a block: the version number and the schema that validates it. */
export interface VersionEntry<
  V extends number = number,
  S extends StandardSchemaV1 = StandardSchemaV1,
> {
  readonly version: V;
  readonly schema: S;
}

/**
 * The erased shape every block definition is assignable to. Functions take `never`, so a
 * definition with any props type fits without `any` and without bivariance tricks.
 */
export interface AnyBlockDefinition {
  readonly type: string;
  readonly version: number;
  readonly schema: StandardSchemaV1;
  readonly description?: string;
  readonly summary?: (props: never) => string;
  /** @deprecated Use `summary` (ADR-0004). */
  readonly component?: (props: never) => unknown;
  readonly migrate?: AnyMigration;
  readonly load?: (props: never, context: never) => Promise<unknown>;
  readonly cache?: BlockCache<never>;
  /** Type-only: every version of this block, oldest first. Never present at run time. */
  readonly '~versions'?: VersionEntry;
}

export interface AnyMigration {
  readonly from: AnyBlockDefinition;
  readonly up: (previous: never) => unknown;
}

/**
 * Migrates the validated props of the previous version into the raw props of this one.
 * The result is validated again with this version's schema, so `up` returns INPUT props.
 */
export interface Migration<P extends AnyBlockDefinition, S extends StandardSchemaV1> {
  readonly from: P;
  readonly up: (previous: Props<P['schema']>) => RawProps<S>;
}

export interface BlockDefinition<
  T extends string,
  V extends number,
  S extends StandardSchemaV1,
  H extends VersionEntry = VersionEntry<V, S>,
  L extends BlockLoader<Props<S>> = never,
> {
  readonly type: T;
  readonly version: V;
  readonly schema: S;
  readonly description?: string;
  readonly summary?: (props: Props<S>) => string;
  /** @deprecated Use `summary` (ADR-0004). */
  readonly component?: (props: Props<S>) => unknown;
  readonly migrate?: AnyMigration;
  readonly load?: L;
  readonly cache?: BlockCache<Props<S>>;
  readonly '~versions'?: H;
}

export interface BlockConfig<
  T extends string,
  V extends number,
  S extends StandardSchemaV1,
  P extends AnyBlockDefinition,
  L extends BlockLoader<Props<S>>,
> {
  readonly type: T;
  readonly version: V;
  readonly schema: S;
  /** What the block is for. It becomes the LLM tool description (see `toToolDefinitions`). */
  readonly description?: string;
  /**
   * One line of text that says what this instance shows: what the MCP preview, an audit log and
   * a model read. Framework-free: the React view lives in `packages/blocks-react`. Its props type
   * IS the schema output: no hand-written props interface to drift.
   */
  readonly summary?: (props: Props<S>) => string;
  /**
   * @deprecated Use `summary` (ADR-0004). It was never a component: the views moved to
   * `packages/blocks-react` in chapter 3, and its only reader wanted text. Read as the summary,
   * turned into a string, until the deprecation closes.
   */
  readonly component?: (props: Props<S>) => unknown;
  /** Only from the same type, one version back: `from` is checked against `PredecessorOf`. */
  readonly migrate?: Migration<P & PredecessorOf<NoInfer<T>, NoInfer<V>>, S>;
  /**
   * Server-only data the block needs beyond its props, resolved by the renderer inside a cache
   * scope. It receives the validated OUTPUT props; what it returns must be serializable.
   */
  readonly load?: L;
  /** Required with `load`: how its data is tagged and how long it lives. */
  readonly cache?: BlockCache<Props<S>>;
}

type BuildTuple<N extends number, Acc extends readonly unknown[] = []> = Acc['length'] extends N
  ? Acc
  : BuildTuple<N, [...Acc, unknown]>;

/** `Prev<3>` is `2`. Used so a migration can only come from the version right before. */
export type Prev<V extends number> = number extends V
  ? number
  : BuildTuple<V> extends readonly [unknown, ...infer Rest]
    ? Rest['length']
    : never;

/** The definition a version `V` of block `T` may migrate from. */
export type PredecessorOf<T extends string, V extends number> = AnyBlockDefinition & {
  readonly type: T;
  readonly version: Prev<V>;
};

/** Every version entry a definition carries, oldest first. */
export type VersionsOf<D> = D extends { readonly '~versions'?: infer H }
  ? Exclude<H, undefined>
  : never;

export class BlockDefinitionError extends Error {
  override readonly name = 'BlockDefinitionError';
  constructor(
    readonly code:
      | 'INVALID_TYPE'
      | 'RESERVED_TYPE'
      | 'INVALID_VERSION'
      | 'MIGRATION_TYPE_MISMATCH'
      | 'MIGRATION_VERSION_GAP'
      | 'MIGRATION_WITHOUT_UP'
      | 'LOAD_WITHOUT_CACHE'
      | 'CACHE_WITHOUT_LOAD'
      | 'DUPLICATE_SUMMARY'
      | 'INVALID_SUMMARY',
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}

/**
 * Defines one version of a block. Throws a `BlockDefinitionError` at definition time (module
 * load), never at render time: a broken definition must fail the build, not a page.
 */
export function defineBlock<
  const T extends string,
  const V extends number,
  S extends StandardSchemaV1,
  P extends AnyBlockDefinition = never,
  // The default is the constraint itself: a block without a loader gets it (`HasLoader` tells the
  // two apart). A `never` default would stop TypeScript from typing an inline `load`'s props.
  L extends BlockLoader<Props<S>> = BlockLoader<Props<S>>,
>(
  config: BlockConfig<T, V, S, P, L>,
): BlockDefinition<T, V, S, VersionsOf<P> | VersionEntry<V, S>, L> {
  if (config.type === FALLBACK_TYPE) {
    throw new BlockDefinitionError('RESERVED_TYPE', `"${FALLBACK_TYPE}" is the fallback type.`);
  }
  if (!BLOCK_TYPE_PATTERN.test(config.type)) {
    throw new BlockDefinitionError(
      'INVALID_TYPE',
      `"${config.type}" is not a kebab-case block type (e.g. "product-grid").`,
    );
  }
  if (config.type.length > MAX_BLOCK_TYPE_LENGTH) {
    throw new BlockDefinitionError(
      'INVALID_TYPE',
      `"${config.type}" has ${config.type.length} characters; the most is ${MAX_BLOCK_TYPE_LENGTH}, so its tool name block_<type> fits in 64.`,
    );
  }
  if (!Number.isInteger(config.version) || config.version < 1) {
    throw new BlockDefinitionError(
      'INVALID_VERSION',
      `"${config.type}" version ${config.version} is not a positive integer.`,
    );
  }
  const migrate = config.migrate;
  if (migrate !== undefined) {
    if (migrate.from.type !== config.type) {
      throw new BlockDefinitionError(
        'MIGRATION_TYPE_MISMATCH',
        `"${config.type}" v${config.version} migrates from a "${migrate.from.type}" block.`,
      );
    }
    if (migrate.from.version !== config.version - 1) {
      throw new BlockDefinitionError(
        'MIGRATION_VERSION_GAP',
        `"${config.type}" v${config.version} migrates from v${migrate.from.version}; it must migrate from v${config.version - 1}.`,
      );
    }
    // A migration without `up` would pass stored props through unchanged: never silently.
    if (typeof migrate.up !== 'function') {
      throw new BlockDefinitionError(
        'MIGRATION_WITHOUT_UP',
        `"${config.type}" v${config.version} migrates from v${migrate.from.version} without an up function.`,
      );
    }
  }
  // An uncached loader would run on every request and could not be invalidated per block.
  if (config.load !== undefined && config.cache === undefined) {
    throw new BlockDefinitionError(
      'LOAD_WITHOUT_CACHE',
      `"${config.type}" v${config.version} has a loader without a cache strategy (cache: { tags, life }).`,
    );
  }
  if (config.load === undefined && config.cache !== undefined) {
    throw new BlockDefinitionError(
      'CACHE_WITHOUT_LOAD',
      `"${config.type}" v${config.version} declares a cache strategy but no loader.`,
    );
  }
  if (config.summary !== undefined && config.component !== undefined) {
    throw new BlockDefinitionError(
      'DUPLICATE_SUMMARY',
      `"${config.type}" v${config.version} declares summary and the deprecated component; keep summary.`,
    );
  }
  const summary = summaryOf(config);
  if (summary !== undefined && typeof summary !== 'function') {
    throw new BlockDefinitionError(
      'INVALID_SUMMARY',
      `"${config.type}" v${config.version} has a summary that is not a function.`,
    );
  }
  return Object.freeze({ ...config, ...(summary === undefined ? {} : { summary }) });
}

/** The summary a config declares, or the one its deprecated `component` stands for, as text. */
function summaryOf<P>(config: {
  readonly summary?: (props: P) => string;
  readonly component?: (props: P) => unknown;
}): ((props: P) => string) | undefined {
  const { summary, component } = config;
  if (summary !== undefined || typeof component !== 'function') return summary;
  return (props) => String(component(props));
}

/** The fields of a definition that are deprecated, and the field that replaces each. */
export const DEPRECATED_FIELDS = { component: 'summary' } as const;

export interface DeprecatedField {
  readonly type: string;
  readonly version: number;
  readonly field: keyof typeof DEPRECATED_FIELDS;
  readonly replacement: (typeof DEPRECATED_FIELDS)[keyof typeof DEPRECATED_FIELDS];
}

/**
 * The deprecated fields a definition was written with, on its own version and on every version
 * it migrates from, oldest last. The run-time side of a deprecation: a remote built against an
 * older registry cannot be found by a search of this repository, only by what it sends.
 */
export function deprecatedFieldsOf(definition: AnyBlockDefinition): DeprecatedField[] {
  const found: DeprecatedField[] = [];
  for (let current: AnyBlockDefinition | undefined = definition; current !== undefined; ) {
    for (const [field, replacement] of Object.entries(DEPRECATED_FIELDS)) {
      if (Object.hasOwn(current, field)) {
        found.push({
          type: current.type,
          version: current.version,
          field: field as keyof typeof DEPRECATED_FIELDS,
          replacement,
        });
      }
    }
    current = current.migrate?.from;
  }
  return found;
}
