import type { Cart } from './cart';
import type { Price } from './pricing';

/**
 * Where carts are kept. The domain declares it; each runtime brings an adapter (memory on the
 * server, the browser's storage, a key-value store at the edge), and every adapter passes
 * `cartRepositoryContract` of `@afa/cart/testing`.
 */
export interface CartRepository {
  /** The stored cart, or `null` when there is none. A record it cannot read is `null` too. */
  load(id: string): Promise<Cart | null>;
  /**
   * Stores `cart` if the stored version is still `cart.version` (0: nothing stored yet), and
   * answers the stored cart at the next version. Otherwise it stores nothing: `conflict`. The
   * guarantees of concurrency are the store's: in one JavaScript thread a check and a write with
   * no `await` between them are atomic; across processes, only a conditional write is.
   */
  save(cart: Cart): Promise<SaveResult>;
}

export type SaveResult =
  | { readonly status: 'saved'; readonly cart: Cart }
  | { readonly status: 'conflict' };

/**
 * What the catalog charges. The domain declares it; the adapter translates whatever the catalog
 * is (the product-grid port, a key-value store) and passes `priceListContract`.
 */
export interface PriceList {
  /** The prices it knows among `skus`, in any order; an unknown SKU is left out. */
  pricesOf(skus: readonly string[]): Promise<readonly Price[]>;
}
