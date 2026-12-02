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
  readonly component?: (props: never) => unknown;
  readonly migrate?: AnyMigration;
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
> {
  readonly type: T;
  readonly version: V;
  readonly schema: S;
  readonly description?: string;
  readonly component?: (props: Props<S>) => unknown;
  readonly migrate?: AnyMigration;
  readonly '~versions'?: H;
}

export interface BlockConfig<
  T extends string,
  V extends number,
  S extends StandardSchemaV1,
  P extends AnyBlockDefinition,
> {
  readonly type: T;
  readonly version: V;
  readonly schema: S;
  /** What the block is for. It becomes the LLM tool description (see `toToolDefinitions`). */
  readonly description?: string;
  /** The props type IS the schema output: no hand-written props interface to drift. */
  readonly component?: (props: Props<S>) => unknown;
  /** Only from the same type, one version back: `from` is checked against `PredecessorOf`. */
  readonly migrate?: Migration<P & PredecessorOf<NoInfer<T>, NoInfer<V>>, S>;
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
      | 'MIGRATION_WITHOUT_UP',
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
>(config: BlockConfig<T, V, S, P>): BlockDefinition<T, V, S, VersionsOf<P> | VersionEntry<V, S>> {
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
  return Object.freeze({ ...config });
}
