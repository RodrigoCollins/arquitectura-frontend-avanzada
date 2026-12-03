import { describe, expect, it, vi } from 'vitest';
import { cartOf } from './cart';
import { memoryCartRepository } from './memory-cart-repository';
import type { CartRepository, PriceList } from './ports';
import { cartCommands, cartPricing, MAX_ATTEMPTS } from './service';
import { staticPriceList } from './static-price-list';

const mug = { sku: 'MUG-2', name: 'Enamel mug', unitCents: 1450, currency: 'EUR' };

/** The composition root of the tests: the domain with in-memory adapters. */
const commandsWith = (carts: CartRepository = memoryCartRepository()) => cartCommands({ carts });

describe('cartCommands', () => {
  it('reads a cart nobody stored as an empty one at version 0', async () => {
    expect(await commandsWith().get('c-1')).toEqual({
      ok: true,
      value: { id: 'c-1', version: 0, lines: [] },
    });
  });

  it('adds, sets and removes through the repository, one version per change', async () => {
    const commands = commandsWith();
    await commands.add('c-1', 'MUG-2', 2);
    await commands.add('c-1', 'PAN-3', 1);
    await commands.setQuantity('c-1', 'MUG-2', 5);
    const result = await commands.remove('c-1', 'PAN-3');
    expect(result).toEqual({
      ok: true,
      value: { id: 'c-1', version: 4, lines: [{ sku: 'MUG-2', quantity: 5 }] },
    });
    expect(await commands.get('c-1')).toEqual(result);
  });

  it('answers a domain error as a value, and stores nothing', async () => {
    const carts = memoryCartRepository();
    const save = vi.spyOn(carts, 'save');
    expect(await commandsWith(carts).add('c-1', 'mug', 1)).toEqual({
      ok: false,
      error: { code: 'INVALID_SKU' },
    });
    expect(save).not.toHaveBeenCalled();
  });

  it('refuses an id that is not a cart id before it reaches the repository', async () => {
    const carts = memoryCartRepository();
    const load = vi.spyOn(carts, 'load');
    for (const id of ['', '../other', 'a'.repeat(65)]) {
      expect(await commandsWith(carts).add(id, 'MUG-2', 1)).toEqual({
        ok: false,
        error: { code: 'INVALID_CART_ID' },
      });
      expect(await commandsWith(carts).get(id)).toEqual({
        ok: false,
        error: { code: 'INVALID_CART_ID' },
      });
    }
    expect(load).not.toHaveBeenCalled();
  });

  it('applies the change again on the newer cart when another save got there first', async () => {
    const carts = memoryCartRepository();
    const other = commandsWith(carts);
    const save = carts.save.bind(carts);
    let raced = false;
    // Between this load and this save, another runtime adds a pan to the same cart.
    const racing: CartRepository = {
      load: (id) => carts.load(id),
      async save(cart) {
        if (!raced) {
          raced = true;
          await other.add('c-1', 'PAN-3', 1);
        }
        return save(cart);
      },
    };
    const result = await commandsWith(racing).add('c-1', 'MUG-2', 2);
    expect(result).toEqual({
      ok: true,
      value: {
        id: 'c-1',
        version: 2,
        lines: [
          { sku: 'PAN-3', quantity: 1 },
          { sku: 'MUG-2', quantity: 2 },
        ],
      },
    });
  });

  it(`answers CONFLICT after ${MAX_ATTEMPTS} attempts that all lost the race`, async () => {
    const save = vi.fn(async () => ({ status: 'conflict' as const }));
    const result = await commandsWith({ load: async () => null, save }).add('c-1', 'MUG-2', 1);
    expect(result).toEqual({ ok: false, error: { code: 'CONFLICT' } });
    expect(save).toHaveBeenCalledTimes(MAX_ATTEMPTS);
  });

  it('lets a failing repository reject: the runtime that called decides how to report it', async () => {
    const carts: CartRepository = {
      load: async () => {
        throw new Error('storage is full');
      },
      save: async () => ({ status: 'conflict' }),
    };
    await expect(commandsWith(carts).add('c-1', 'MUG-2', 1)).rejects.toThrow('storage is full');
  });

  it('refuses a stored cart under another id: an adapter bug must not leak one cart into another', async () => {
    const carts: CartRepository = {
      load: async () => cartOf('c-2', 1, [{ sku: 'MUG-2', quantity: 1 }]),
      save: async () => ({ status: 'conflict' }),
    };
    await expect(commandsWith(carts).get('c-1')).rejects.toThrow(
      'The cart repository answered cart c-2 for c-1',
    );
  });
});

describe('cartPricing', () => {
  it('quotes untrusted lines with the price list, asking it once per SKU', async () => {
    const prices = staticPriceList([mug]);
    const pricesOf = vi.spyOn(prices, 'pricesOf');
    const result = await cartPricing({ prices }).quote([
      { sku: 'MUG-2', quantity: 2 },
      { sku: 'GONE-9', quantity: 1 },
    ]);
    expect(result.ok && result.value.subtotalCents).toBe(2900);
    expect(result.ok && result.value.unavailable).toEqual(['GONE-9']);
    expect(pricesOf).toHaveBeenCalledExactlyOnceWith(['MUG-2', 'GONE-9']);
  });

  it('refuses invalid lines before it asks the price list', async () => {
    const prices: PriceList = { pricesOf: vi.fn(async () => []) };
    expect(await cartPricing({ prices }).quote([{ sku: 'MUG-2', quantity: 0 }])).toEqual({
      ok: false,
      error: { code: 'INVALID_LINES' },
    });
    expect(prices.pricesOf).not.toHaveBeenCalled();
  });

  it('does not ask the price list for an empty cart', async () => {
    const prices: PriceList = { pricesOf: vi.fn(async () => []) };
    expect((await cartPricing({ prices }).quote([])).ok).toBe(true);
    expect(prices.pricesOf).not.toHaveBeenCalled();
  });

  it('treats an answer that is not a list as no prices', async () => {
    const prices = { pricesOf: async () => 'not a list' } as unknown as PriceList;
    const result = await cartPricing({ prices }).quote([{ sku: 'MUG-2', quantity: 1 }]);
    expect(result.ok && result.value.unavailable).toEqual(['MUG-2']);
  });
});
