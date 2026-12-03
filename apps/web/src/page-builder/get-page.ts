import 'server-only';
import { cacheLife } from 'next/cache';
import { draftMode } from 'next/headers';
import { tagScope } from '../cache/next-cache';
import { content } from '../content/content';
import type { StoredPage } from '../content/content-source';
import { pageEntryTags } from './page-tags';

/**
 * The stored page, cached until something it holds changes. It is tagged with the page and with
 * each of its blocks: publishing one block expires this entry (it holds that block's props) but
 * not the data entries of the other blocks. A block it does not hold yet reaches it through the
 * page tag (see `publishBlockWith`). In preview (Draft Mode) Next.js runs it on every
 * request and stores nothing, so the drafts never reach the published cache.
 */
export async function getPage(slug: string): Promise<StoredPage | null> {
  'use cache';
  cacheLife('max');
  const { isEnabled } = await draftMode();
  const page = await content.getPage(slug, isEnabled ? 'draft' : 'published');
  tagScope('getPage', ...pageEntryTags(slug, page));
  return page;
}
