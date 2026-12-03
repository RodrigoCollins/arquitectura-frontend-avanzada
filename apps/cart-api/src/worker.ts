import { cartCommands, cartPricing } from '@afa/cart';
import { handleCartRequest } from './http';
import type { KeyValueStore } from './kv';
import { kvCartRepository } from './kv-cart-repository';
import { kvPriceList } from './kv-price-list';

/** What the platform binds to the worker: one key-value store for carts and prices. */
export interface Env {
  readonly CART_KV: KeyValueStore;
}

/**
 * The composition root of the edge runtime: the cart domain over the bound store, behind a
 * web-standard fetch handler. Only web-platform globals (`Request`, `Response`, `crypto`,
 * `console`): the worker's `tsconfig.json` has no Node types.
 */
export default {
  fetch(request: Request, env: Env): Promise<Response> {
    return handleCartRequest(request, {
      commands: cartCommands({ carts: kvCartRepository(env.CART_KV) }),
      pricing: cartPricing({ prices: kvPriceList(env.CART_KV) }),
      errorId: () => crypto.randomUUID(),
      report: (errorId, error) => {
        // The class only: a message may quote a token of the store (see chapter 6).
        const kind = error instanceof Error ? error.name : typeof error;
        console.error(`[cart-api] internal error ${errorId}: ${kind}`);
      },
    });
  },
};
