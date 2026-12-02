import type { Product, ProductCatalog } from '@afa/registry/blocks/product-grid';

/**
 * The product-grid loader's port, in memory. `latencyMs` stands in for a commerce API, so each
 * block visibly streams on its own when it is not served from the cache.
 */
export function createInMemoryCatalog(
  products: readonly Product[],
  options: { readonly latencyMs?: number } = {},
): ProductCatalog {
  const byId = new Map(products.map((product) => [product.id, product]));
  return {
    async getProducts(ids) {
      await new Promise((resolve) => setTimeout(resolve, options.latencyMs ?? 0));
      return ids.flatMap((id) => {
        const product = byId.get(id);
        return product === undefined ? [] : [{ ...product }];
      });
    },
  };
}
