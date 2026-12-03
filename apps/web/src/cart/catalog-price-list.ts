import type { PriceList } from '@afa/cart';
import type { ProductCatalog } from '@afa/registry/blocks/product-grid';

/**
 * The cart's price list over the product grid's catalog port: one adapter translating between two
 * models. The cart never imports `Product`, and the grid never learns what a `Price` is.
 */
export function catalogPriceList(catalog: ProductCatalog): PriceList {
  return {
    async pricesOf(skus) {
      if (skus.length === 0) return [];
      const products = await catalog.getProducts([...new Set(skus)]);
      return products.map(({ id, name, priceCents, currency }) => ({
        sku: id,
        name,
        unitCents: priceCents,
        currency,
      }));
    },
  };
}
