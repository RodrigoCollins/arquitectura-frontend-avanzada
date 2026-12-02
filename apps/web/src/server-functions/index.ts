import 'server-only';
import { updateTag } from 'next/cache';
import { content } from '../content/content';
import { publishBlockFunction } from '../preview/publish';

/**
 * Every server function of the app, built at the composition root with its ports. A
 * `'use server'` export delegates to one of these and does nothing else
 * (`server-functions.contract.test.ts`); the list and each policy are pinned there.
 */
export const serverFunctions = {
  // A Server Action is the only place `updateTag` runs: the editor's next read waits for the
  // published block instead of being served the stale one.
  publishBlock: publishBlockFunction({ content, invalidate: updateTag }),
};
