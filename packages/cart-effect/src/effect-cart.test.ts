import { type CartRepository, cartOf, MAX_ATTEMPTS, memoryCartRepository } from '@afa/cart';
import { Effect } from 'effect';
import { describe, expect, it } from 'vitest';
import { addToCart, cartsFrom } from './effect-cart';

/** The runtime's edge: provide the layer, run the effect, get its success or failure as data. */
const run = (repository: CartRepository, id: string, sku: string, quantity: number) =>
  Effect.runPromise(
    Effect.result(Effect.provide(addToCart(id, sku, quantity), cartsFrom(repository))),
  );

describe('addToCart, composed with Effect layers', () => {
  it('adds through the same repository adapter, provided as a layer', async () => {
    const result = await run(memoryCartRepository(), 'c-1', 'MUG-2', 2);
    expect(result).toMatchObject({
      _tag: 'Success',
      success: { id: 'c-1', version: 1, lines: [{ sku: 'MUG-2', quantity: 2 }] },
    });
  });

  it('fails with a typed domain error', async () => {
    const result = await run(memoryCartRepository(), 'c-1', 'mug', 1);
    expect(result).toMatchObject({
      _tag: 'Failure',
      failure: { _tag: 'CartRefused', error: { code: 'INVALID_SKU' } },
    });
  });

  it('fails with a typed store failure where the plain service rejects', async () => {
    const broken: CartRepository = {
      load: async () => {
        throw new Error('storage is full');
      },
      save: async () => ({ status: 'conflict' }),
    };
    const result = await run(broken, 'c-1', 'MUG-2', 1);
    expect(result).toMatchObject({ _tag: 'Failure', failure: { _tag: 'StoreFailed' } });
  });

  it('fails with a store failure when the repository answers another cart, as the plain service does', async () => {
    const leaking: CartRepository = {
      load: async () => cartOf('other', 1, []),
      save: async (cart) => ({ status: 'saved', cart }),
    };
    const result = await run(leaking, 'mine', 'MUG-2', 1);
    expect(result).toMatchObject({ _tag: 'Failure', failure: { _tag: 'StoreFailed' } });
  });

  it(`answers CONFLICT after ${MAX_ATTEMPTS} lost races, as the plain service does`, async () => {
    const racing: CartRepository = {
      load: async () => null,
      save: async () => ({ status: 'conflict' }),
    };
    const result = await run(racing, 'c-1', 'MUG-2', 1);
    expect(result).toMatchObject({
      _tag: 'Failure',
      failure: { _tag: 'CartRefused', error: { code: 'CONFLICT' } },
    });
  });
});
