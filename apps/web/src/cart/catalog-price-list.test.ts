import { isSku } from '@afa/cart';
import { priceListContract } from '@afa/cart/testing';
import { describe, expect, it } from 'vitest';
import { createInMemoryCatalog } from '../catalog/in-memory-catalog';
import products from '../catalog/products.json';
import { catalogPriceList } from './catalog-price-list';

priceListContract('catalogPriceList', (prices) =>
  catalogPriceList(
    createInMemoryCatalog(
      prices.map(({ sku, name, unitCents, currency }) => ({
        id: sku,
        name,
        priceCents: unitCents,
        currency,
      })),
    ),
  ),
);

describe('the catalog and the cart', () => {
  it('sells only products the cart can hold: every product id is a SKU', () => {
    expect(products.map((product) => product.id).filter((id) => !isSku(id))).toEqual([]);
  });
});
