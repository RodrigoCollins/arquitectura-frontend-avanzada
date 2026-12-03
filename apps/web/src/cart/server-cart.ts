import 'server-only';
import { cartPricing } from '@afa/cart';
import { catalog } from '../catalog/catalog';
import { catalogPriceList } from './catalog-price-list';

/**
 * The composition root of the Next.js server runtime: the cart domain priced by the product
 * catalog the grid reads. The server keeps no carts (the browser does); it owns the prices.
 */
export const serverCartPricing = cartPricing({ prices: catalogPriceList(catalog) });
