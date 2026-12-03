import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { pageFederation, REMOTES, remoteTag } from '../remotes/remotes';

/**
 * Resolves a stored page through the federated registry: local blocks by the page builder's
 * registry, `reviews-*` by the reviews remote. Cached for the same reason as `RemoteBlockView`,
 * and tagged with every remote, so a release of one re-resolves the pages that hold its blocks.
 * The result is plain data: resolved props, and fallbacks with their stored input.
 */
export async function resolveStoredBlocks(blocks: readonly unknown[]) {
  'use cache';
  cacheLife('max');
  cacheTag(...REMOTES.map(({ name }) => remoteTag(name)));
  const { registry } = await pageFederation();
  return registry.resolvePage({ blocks });
}
