import type {
  AnyBlockDefinition,
  BlockLoader,
  Props,
  RawProps,
  VersionEntry,
  VersionsOf,
} from './define-block';

/** Anything that carries block definitions: a registry, or a plain list of definitions. */
export interface HasDefinitions<D extends AnyBlockDefinition = AnyBlockDefinition> {
  readonly definitions: readonly D[];
}

export type DefinitionsOf<R extends HasDefinitions> = R['definitions'][number];

type DocumentEntry<T extends string, E> =
  E extends VersionEntry<infer V, infer S>
    ? { readonly type: T; readonly version: V; readonly props: RawProps<S> }
    : never;

/** One stored block of a definition, in any of its versions (raw, unvalidated props). */
export type BlockDocumentOf<D extends AnyBlockDefinition> = D extends AnyBlockDefinition
  ? DocumentEntry<D['type'], VersionsOf<D>>
  : never;

/**
 * The discriminated union of every block a stored page may contain: one member per type AND
 * version, discriminated by `type` and then by `version`. It is derived from the registry, so
 * registering a block or a version is the only edit.
 */
export type BlockDocument<R extends HasDefinitions> = BlockDocumentOf<DefinitionsOf<R>>;

/** A stored page, as the CMS, an experiment or an LLM produces it. */
export interface PageDocument<R extends HasDefinitions> {
  readonly blocks: readonly BlockDocument<R>[];
}

/** A resolved block: always the LATEST version, with validated output props. */
export type ResolvedBlockOf<D extends AnyBlockDefinition> = D extends AnyBlockDefinition
  ? { readonly type: D['type']; readonly version: D['version']; readonly props: Props<D['schema']> }
  : never;

export type ResolvedBlock<R extends HasDefinitions> = ResolvedBlockOf<DefinitionsOf<R>>;

/**
 * True when a definition declares a loader. `defineBlock` gives a block without one the bare
 * constraint `BlockLoader<Props<S>>` as its loader type, and no real loader is assignable from
 * it: a real one names its context or its data, which that constraint leaves as `never`/`unknown`.
 */
export type HasLoader<D extends AnyBlockDefinition> = D extends { readonly load?: infer L }
  ? [L] extends [undefined]
    ? false
    : BlockLoader<Props<D['schema']>> extends L
      ? false
      : true
  : false;

/** What the loader of a definition resolves to; `never` for a block without a loader. */
export type LoadedDataOf<D extends AnyBlockDefinition> =
  HasLoader<D> extends true
    ? D extends { readonly load?: (props: never, context: never) => Promise<infer Data> }
      ? Data
      : never
    : never;

/** The context the loader of a definition needs; `never` for a block without a loader. */
type ContextOf<D extends AnyBlockDefinition> = D extends AnyBlockDefinition
  ? HasLoader<D> extends true
    ? D extends { readonly load?: (props: never, context: infer C) => Promise<unknown> }
      ? C
      : never
    : never
  : never;

type UnionToIntersection<U> = (U extends unknown ? (union: U) => void : never) extends (
  intersection: infer I,
) => void
  ? I
  : never;

/**
 * Everything the loaders of a registry need, as one object: the intersection of each loader's
 * context. The app builds it once, so a new block whose loader needs a new port is a type error
 * at the composition root until that port is supplied.
 */
export type LoadContext<R extends HasDefinitions> = UnionToIntersection<
  ContextOf<DefinitionsOf<R>>
>;
