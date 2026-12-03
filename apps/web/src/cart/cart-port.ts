import type { AddAnswer, CartPort } from '@afa/blocks-react/cart';
import type { CartCommands } from '@afa/cart';

/** The one cart of a browser: its storage belongs to one visitor. */
export const GUEST_CART = 'guest';

/**
 * The island's port over the cart commands: an adapter between the island's model (one product,
 * three reasons) and the domain's (lines, error codes). A port that fails (a blocked storage)
 * answers `unavailable`, because the island calls it from an event handler, where a rejection
 * would reach no error boundary.
 */
export function cartPortOf(commands: CartCommands, id: string = GUEST_CART): CartPort {
  return {
    async quantityOf(sku) {
      try {
        const cart = await commands.get(id);
        return cart.ok ? (cart.value.lines.find((line) => line.sku === sku)?.quantity ?? 0) : 0;
      } catch {
        return 0;
      }
    },
    async add(sku): Promise<AddAnswer> {
      try {
        const result = await commands.add(id, sku, 1);
        if (result.ok) {
          const quantity = result.value.lines.find((line) => line.sku === sku)?.quantity ?? 0;
          return { ok: true, quantity };
        }
        if (result.error.code === 'CART_FULL') return { ok: false, reason: 'full' };
        if (result.error.code === 'QUANTITY_LIMIT') return { ok: false, reason: 'limit' };
        return { ok: false, reason: 'unavailable' };
      } catch {
        return { ok: false, reason: 'unavailable' };
      }
    },
  };
}
