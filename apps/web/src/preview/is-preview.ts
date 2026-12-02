import 'server-only';
import { cacheLife } from 'next/cache';
import { draftMode } from 'next/headers';

/**
 * Whether the editor is in preview. `draftMode().isEnabled` is the one request value Next.js
 * allows in a `'use cache'` scope, and in Draft Mode every cache scope runs on each request: out
 * of preview this is a cached `false` and the page keeps its static shell.
 */
export async function isPreview(): Promise<boolean> {
  'use cache';
  cacheLife('max');
  return (await draftMode()).isEnabled;
}
