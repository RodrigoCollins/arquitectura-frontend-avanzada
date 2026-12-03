import 'server-only';
import { updateTag } from 'next/cache';
import { proposeBlockFunction } from '../ai/propose-block';
import { quoteCartFunction } from '../cart/quote-cart';
import { serverCartPricing } from '../cart/server-cart';
import { content } from '../content/content';
import { appRegistry } from '../page-builder/registry';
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
  // Server-only: no `'use server'` export calls it. The agent loop (chapter 12) runs it with the
  // request's session, so a model's tool call meets the same contract as a form post.
  proposeBlock: proposeBlockFunction(appRegistry),
  // Server-only until a checkout calls it (chapter 11): the browser cart, priced by the server.
  quoteCart: quoteCartFunction(serverCartPricing),
};
