import { blockTag } from '@afa/registry';
import type { StoredPage } from '../content/content-source';

export function pageTag(slug: string): string {
  return `page:${slug}`;
}

/**
 * The tags of a stored page's cache entry: the page, then each block it holds. Framework-free, so
 * `getPage` applies them and the publish step can tell which entry a block reaches.
 */
export function pageEntryTags(slug: string, page: StoredPage | null): readonly string[] {
  return [pageTag(slug), ...(page?.blocks.map(({ id }) => blockTag(id)) ?? [])];
}
