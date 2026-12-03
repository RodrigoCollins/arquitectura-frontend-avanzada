import { type TagOf, tags } from '../cache/tags';
import type { StoredPage } from '../content/content-source';

/**
 * The tags of a stored page's cache entry: the page, then each block it holds. Framework-free, so
 * `getPage` applies them and the publish step can tell which entry a block reaches.
 */
export function pageEntryTags(
  slug: string,
  page: StoredPage | null,
): readonly TagOf<'page' | 'block'>[] {
  return [tags.page(slug), ...(page?.blocks.map(({ id }) => tags.block(id)) ?? [])];
}
