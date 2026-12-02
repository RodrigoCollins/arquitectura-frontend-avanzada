import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import type { StoredBlock } from '../content/content-source';

export interface PlannedBlock<B> {
  readonly id: string;
  readonly block: B | FallbackBlock;
  /** The input it was stored as: the `raw` of a fallback the renderer makes for it later. */
  readonly raw: unknown;
}

/**
 * Pairs each resolved block with the id and the input it was stored under. `resolvePage` keeps the order and
 * the length of the page, a fallback in place of each bad block, so the index is the pairing.
 * In production a fallback renders nothing: it is left out here, before any Suspense boundary.
 */
export function planPage<B extends { readonly type: string }>(
  stored: readonly StoredBlock[],
  resolved: readonly (B | FallbackBlock)[],
  { showFallbacks }: { readonly showFallbacks: boolean },
): readonly PlannedBlock<B>[] {
  return resolved.flatMap((block, index) => {
    const entry = stored[index];
    if (entry === undefined) return [];
    if (block.type === FALLBACK_TYPE && !showFallbacks) return [];
    return [{ id: entry.id, block, raw: entry.block }];
  });
}
