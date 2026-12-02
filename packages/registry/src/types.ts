import type { AnyBlockDefinition, Props, RawProps, VersionEntry, VersionsOf } from './define-block';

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
