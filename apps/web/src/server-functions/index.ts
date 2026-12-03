import 'server-only';
import { proposeBlockFunction } from '../ai/propose-block';
import { expire } from '../cache/next-cache';
import { quoteCartFunction } from '../cart/quote-cart';
import { serverCartPricing, serverCartSync } from '../cart/server-cart';
import { syncCartFunction } from '../cart/sync-cart';
import { content } from '../content/content';
import { appRegistry } from '../page-builder/registry';
import { publishBlockFunction } from '../preview/publish';

/**
 * Every server function of the app, built at the composition root with its ports. A
 * `'use server'` export delegates to one of these and does nothing else
 * (`server-functions.contract.test.ts`); the list and each policy are pinned there.
 */
export const serverFunctions = {
  // Expired now (`updateTag`, INVALIDATIONS): the editor's next read waits for the published block
  // instead of being served the stale one. Only a Server Action may do that.
  publishBlock: publishBlockFunction({ content, invalidate: (tag) => expire('publishBlock', tag) }),
  // Server-only: no `'use server'` export calls it. The agent loop (chapter 12) runs it with the
  // request's session, so a model's tool call meets the same contract as a form post.
  proposeBlock: proposeBlockFunction(appRegistry),
  // The checkout prices the browser's lines with the server's prices (chapter 11).
  quoteCart: quoteCartFunction(serverCartPricing),
  // The browser's sync engine pushes its outbox here; each mutation applies once (chapter 11).
  syncCart: syncCartFunction(serverCartSync),
};
