import {
  addItem,
  type Cart,
  type CartError,
  emptyCart,
  isCartId,
  linesFrom,
  type Result,
  removeItem,
  setQuantity,
} from './cart';
import type { CartRepository, PriceList } from './ports';
import { type Quote, type QuoteError, quote } from './pricing';

/** Loads, changes and saves at most this many times before it answers `CONFLICT`. */
export const MAX_ATTEMPTS = 3;

export type CommandError = CartError | { readonly code: 'CONFLICT' };

/** The use cases that change a cart. Domain errors are values; a failing port rejects. */
export interface CartCommands {
  get(id: string): Promise<Result<Cart, CartError>>;
  add(id: string, sku: string, quantity: number): Promise<Result<Cart, CommandError>>;
  setQuantity(id: string, sku: string, quantity: number): Promise<Result<Cart, CommandError>>;
  remove(id: string, sku: string): Promise<Result<Cart, CommandError>>;
}

export interface CartPricing {
  /** Prices lines the caller sent: they are checked as untrusted data first. */
  quote(lines: unknown): Promise<Result<Quote, CartError | QuoteError>>;
}

const invalidId = { ok: false, error: { code: 'INVALID_CART_ID' } } as const;

/**
 * The cart's commands over a repository: the one port they need. Each runtime calls this in its
 * own composition root with its own adapter; nothing here knows which runtime it is.
 */
export function cartCommands({ carts }: { readonly carts: CartRepository }): CartCommands {
  const load = async (id: string): Promise<Cart> => {
    const stored = await carts.load(id);
    if (stored === null) return emptyCart(id);
    if (stored.id !== id) {
      throw new Error(`The cart repository answered cart ${stored.id} for ${id}`);
    }
    return stored;
  };

  /**
   * Optimistic concurrency: load, change, save if nobody saved in between. A lost race applies
   * the same change to the newer cart, so two runtimes adding to one cart both count, as long as
   * the adapter's save is atomic (see `CartRepository`).
   */
  const change = async (
    id: string,
    apply: (cart: Cart) => Result<Cart, CartError>,
  ): Promise<Result<Cart, CommandError>> => {
    if (!isCartId(id)) return invalidId;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const changed = apply(await load(id));
      if (!changed.ok) return changed;
      const saved = await carts.save(changed.value);
      if (saved.status === 'saved') return { ok: true, value: saved.cart };
    }
    return { ok: false, error: { code: 'CONFLICT' } };
  };

  return {
    get: async (id) => (isCartId(id) ? { ok: true, value: await load(id) } : invalidId),
    add: (id, sku, quantity) => change(id, (cart) => addItem(cart, sku, quantity)),
    setQuantity: (id, sku, quantity) => change(id, (cart) => setQuantity(cart, sku, quantity)),
    remove: (id, sku) => change(id, (cart) => removeItem(cart, sku)),
  };
}

/** Pricing over a price list: the one port it needs. */
export function cartPricing({ prices }: { readonly prices: PriceList }): CartPricing {
  return {
    async quote(raw) {
      const lines = linesFrom(raw);
      if (!lines.ok) return lines;
      if (lines.value.length === 0) return quote([], []);
      const answered = await prices.pricesOf(lines.value.map((line) => line.sku));
      return quote(lines.value, Array.isArray(answered) ? answered : []);
    },
  };
}
