import { describe, expect, it } from 'vitest';
import { type Product, type ProductCatalog, productGrid } from '.';

const product = (id: string): Product => ({ id, name: id, priceCents: 1999, currency: 'EUR' });
/** A catalog that answers in its own order and knows only some ids, as a real one does. */
const catalog = (known: readonly string[]): ProductCatalog => ({
  getProducts: async (ids) =>
    [...known]
      .reverse()
      .filter((id) => ids.includes(id))
      .map(product),
});

describe('product-grid loader', () => {
  it('returns the products in the order of the props, and the ids it could not find', async () => {
    const data = await productGrid.load?.(
      { columns: 3, productIds: ['A-1', 'GONE-1', 'B-2'] },
      { catalog: catalog(['A-1', 'B-2']) },
    );
    expect(data).toEqual({ products: [product('A-1'), product('B-2')], missing: ['GONE-1'] });
  });

  it('tags its data by product, so a price change invalidates every grid that shows it', () => {
    expect(productGrid.cache?.tags({ columns: 3, productIds: ['A-1', 'B-2'] })).toEqual([
      'product:A-1',
      'product:B-2',
    ]);
    expect(productGrid.cache?.life).toBe('hours');
  });
});
