import type { AddAnswer, CartPort } from '@afa/blocks-react/cart';
import type { CartSync, Interactions } from './browser-sync';

/** No spans: each mutation runs as it is. */
const UNTRACED: Interactions = { run: (_, mutate) => mutate() };

const quantityIn = (lines: readonly { sku: string; quantity: number }[], sku: string) =>
  lines.find((line) => line.sku === sku)?.quantity ?? 0;

/**
 * The island's port over the sync engine: an adapter between the island's model (one product,
 * three reasons) and the engine's (an optimistic view, error codes). The island did not change
 * when the cart went from local to synced: its port says nothing of where the cart lives. The
 * answer is the optimistic one; the server may still roll it back (the checkout shows why). Each
 * add is the interaction `cart.add` (a span the push that carries it links to).
 */
export function cartPortOf(engine: CartSync, interactions = UNTRACED): CartPort {
  return {
    async quantityOf(sku) {
      return quantityIn(engine.view().state, sku);
    },
    async add(sku): Promise<AddAnswer> {
      const result = interactions.run('cart.add', () =>
        engine.mutate({ kind: 'add', sku, quantity: 1 }),
      );
      if (result.ok) return { ok: true, quantity: quantityIn(engine.view().state, sku) };
      if (result.error.code === 'CART_FULL') return { ok: false, reason: 'full' };
      if (result.error.code === 'QUANTITY_LIMIT') return { ok: false, reason: 'limit' };
      return { ok: false, reason: 'unavailable' };
    },
  };
}
