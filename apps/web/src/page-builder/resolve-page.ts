import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { pageFederation, REMOTES, remoteTag } from '../remotes/remotes';

/**
 * Resolves a stored page through the federated registry: local blocks by the page builder's
 * registry, `reviews-*` by the reviews remote. Cached like `RemoteBlockView`, and tagged with
 * every remote, so a release of one re-resolves the pages that hold its blocks. The result is
 * plain data (a remote block whose props are not falls back alone), and a fallback found here is
 * reported when the entry is filled, not on each request.
 */
export async function resolveStoredBlocks(blocks: readonly unknown[]) {
  'use cache';
  cacheLife('max');
  cacheTag(...REMOTES.map(({ name }) => remoteTag(name)));
  const { registry } = await pageFederation();
  return registry.resolvePage({ blocks });
}
