import 'server-only';
import { type CartLine, cartPricing } from '@afa/cart';
import { createReceiver, memoryDocStore } from '@afa/sync';
import { catalog } from '../catalog/catalog';
import { catalogPriceList } from './catalog-price-list';
import { applyCartPayload } from './sync-cart';

/**
 * The composition root of the Next.js server runtime: the cart domain priced by the product
 * catalog the grid reads. The server owns the prices.
 */
export const serverCartPricing = cartPricing({ prices: catalogPriceList(catalog) });

/**
 * The server copy of each browser's cart (chapter 11): the receiver of the sync engine over a
 * bounded memory store. One process, one copy: a deployment with several instances needs a shared
 * store with a conditional write (see "Planned").
 */
export const serverCartSync = createReceiver({
  store: memoryDocStore<readonly CartLine[]>(),
  initial: [] as readonly CartLine[],
  apply: applyCartPayload,
});
