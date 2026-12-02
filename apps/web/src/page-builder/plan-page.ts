import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import type { StoredBlock } from '../content/content-source';

export interface PlannedBlock<B> {
  readonly id: string;
  readonly block: B | FallbackBlock;
}

/**
 * Pairs each resolved block with the id it was stored under. `resolvePage` keeps the order and
 * the length of the page, a fallback in place of each bad block, so the index is the pairing.
 * In production a fallback renders nothing: it is left out here, before any Suspense boundary.
 */
export function planPage<B extends { readonly type: string }>(
  stored: readonly StoredBlock[],
  resolved: readonly (B | FallbackBlock)[],
  { showFallbacks }: { readonly showFallbacks: boolean },
): readonly PlannedBlock<B>[] {
  return resolved.flatMap((block, index) => {
    const id = stored[index]?.id;
    if (id === undefined) return [];
    if (block.type === FALLBACK_TYPE && !showFallbacks) return [];
    return [{ id, block }];
  });
}
