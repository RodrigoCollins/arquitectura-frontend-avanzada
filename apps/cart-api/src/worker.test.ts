import { describe, expect, it } from 'vitest';
import { memoryKv } from './__testing__/memory-kv';
import { priceKey } from './kv-price-list';
import worker from './worker';

describe('the worker: the composition root of the edge runtime', () => {
  it('serves the cart API over the store its environment binds', async () => {
    const { store } = memoryKv([
      [
        priceKey('MUG-2'),
        JSON.stringify({ sku: 'MUG-2', name: 'Enamel mug', unitCents: 1450, currency: 'EUR' }),
      ],
    ]);
    const env = { CART_KV: store };
    await worker.fetch(
      new Request('https://cart.example/carts/c-1/items', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sku: 'MUG-2', quantity: 3 }),
      }),
      env,
    );
    const response = await worker.fetch(new Request('https://cart.example/carts/c-1'), env);
    expect(await response.json()).toMatchObject({
      cart: { id: 'c-1', version: 1 },
      quote: { itemCount: 3, subtotalCents: 4350 },
    });
  });
});
