import { priceListContract } from '@afa/cart/testing';
import { describe, expect, it } from 'vitest';
import { memoryKv } from './__testing__/memory-kv';
import { kvPriceList, priceKey } from './kv-price-list';

priceListContract('kvPriceList', (prices) =>
  kvPriceList(
    memoryKv(prices.map((price) => [priceKey(price.sku), JSON.stringify(price)] as const)).store,
  ),
);

describe('kvPriceList', () => {
  it('leaves out a record it cannot read: the quote lists that SKU as unavailable', async () => {
    const { store } = memoryKv([
      [priceKey('MUG-2'), 'not json'],
      [
        priceKey('PAN-3'),
        JSON.stringify({ sku: 'KETTLE-1', name: 'Pan', unitCents: 1, currency: 'EUR' }),
      ],
    ]);
    expect(await kvPriceList(store).pricesOf(['MUG-2', 'PAN-3'])).toEqual([]);
  });
});
