import { createContext } from 'react';

/**
 * What the add-to-cart island needs from a cart, declared by the island: the port belongs to the
 * code that uses it. The app adapts its cart to it (`apps/web/src/cart/cart-port.ts`), so this
 * package knows nothing of where the cart lives.
 */
export interface CartPort {
  /** Units of this product in the cart; 0 when it cannot tell. */
  quantityOf(sku: string): Promise<number>;
  /** Adds one unit. Never rejects: a failure is a reason the island can show. */
  add(sku: string): Promise<AddAnswer>;
}

export type AddAnswer =
  | { readonly ok: true; readonly quantity: number }
  | { readonly ok: false; readonly reason: 'full' | 'limit' | 'unavailable' };

/**
 * React's injection point for the port. `null` without a provider: the island renders, and its
 * button stays disabled.
 */
export const CartContext = createContext<CartPort | null>(null);
