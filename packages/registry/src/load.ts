import type { AnyBlockDefinition, CacheLifeProfile } from './define-block';
import type { HasDefinitions, ResolvedBlockOf } from './types';

/** Reserved for block instances: a block's own tags never start with it. */
export const BLOCK_TAG_PREFIX = 'block:';

/** The cache tag of one block instance on a page: what a preview invalidates. */
export function blockTag(id: string): string {
  return `${BLOCK_TAG_PREFIX}${id}`;
}

/**
 * How the renderer loads one block: the tags and the life to give its cache entry, and the loader
 * bound to the block's props. Framework-free: the renderer applies `tags` and `life` with its own
 * cache API (`cacheTag` and `cacheLife` in Next.js).
 */
export interface LoadPlan<C> {
  /** `blockTag(id)` first, then the tags the block declares for these props. */
  readonly tags: readonly string[];
  readonly life: CacheLifeProfile;
  readonly run: (context: C) => Promise<unknown>;
}

/**
 * The load plan of a resolved block, or `null` when its type has no loader. It calls the block's
 * `cache.tags`, and `run` calls its `load`: both are block code and may throw, so the renderer
 * calls them where a throw becomes a fallback.
 */
export function loadPlanOf<D extends AnyBlockDefinition, C>(
  registry: HasDefinitions<D>,
  block: ResolvedBlockOf<D>,
  id: string,
): LoadPlan<C> | null {
  const definition: AnyBlockDefinition | undefined = registry.definitions.find(
    (candidate) => candidate.type === block.type,
  );
  const { load, cache } = definition ?? {};
  if (load === undefined || cache === undefined) return null;
  // `load` and `cache.tags` were type-checked against this block's output props in defineBlock;
  // the registry erases them to `never` parameters, and `block.props` are those output props.
  const props = block.props as never;
  return {
    tags: [blockTag(id), ...cache.tags(props)],
    life: cache.life,
    run: (context) => load(props, context as never),
  };
}
