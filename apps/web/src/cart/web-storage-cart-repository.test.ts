import { cartOf } from '@afa/cart';
import { cartRepositoryContract } from '@afa/cart/testing';
import { describe, expect, it, vi } from 'vitest';
import { type StorageLike, webStorageCartRepository } from './web-storage-cart-repository';

/** The part of `localStorage` the adapter uses, over a `Map`: no DOM in the unit suite. */
function memoryStorage(): StorageLike & { readonly items: Map<string, string> } {
  const items = new Map<string, string>();
  return {
    items,
    getItem: (key) => items.get(key) ?? null,
    setItem: (key, value) => {
      items.set(key, value);
    },
  };
}

cartRepositoryContract('webStorageCartRepository', () => {
  const storage = memoryStorage();
  return webStorageCartRepository(() => storage);
});

describe('webStorageCartRepository', () => {
  it('does not touch the storage until it is used: it can be made during a server render', () => {
    const storage = vi.fn(memoryStorage);
    webStorageCartRepository(storage);
    expect(storage).not.toHaveBeenCalled();
  });

  it('keeps one record per cart under a prefixed key', async () => {
    const storage = memoryStorage();
    await webStorageCartRepository(() => storage).save(
      cartOf('guest', 0, [{ sku: 'MUG-2', quantity: 1 }]),
    );
    expect(JSON.parse(storage.items.get('afa.cart.guest') ?? '')).toEqual({
      schema: 1,
      version: 1,
      lines: [{ sku: 'MUG-2', quantity: 1 }],
    });
  });

  it('reads a record anyone could have edited as untrusted data: what it cannot read is no cart', async () => {
    const records = [
      'not json',
      'null',
      '[]',
      JSON.stringify({ schema: 2, version: 1, lines: [] }),
      JSON.stringify({ schema: 1, version: 0, lines: [] }),
      JSON.stringify({ schema: 1, version: 1.5, lines: [] }),
      JSON.stringify({ schema: 1, version: 1, lines: [{ sku: 'MUG-2', quantity: 1000 }] }),
      JSON.stringify({ schema: 1, version: 1, lines: [{ sku: '<script>', quantity: 1 }] }),
    ];
    for (const record of records) {
      const storage = memoryStorage();
      storage.items.set('afa.cart.guest', record);
      expect(await webStorageCartRepository(() => storage).load('guest'), record).toBeNull();
    }
  });

  it('saves over a record it cannot read, as over no cart', async () => {
    const storage = memoryStorage();
    storage.items.set('afa.cart.guest', 'not json');
    const result = await webStorageCartRepository(() => storage).save(cartOf('guest', 0, []));
    expect(result).toEqual({ status: 'saved', cart: { id: 'guest', version: 1, lines: [] } });
  });

  it('rejects a save past the largest safe version and keeps the record it has', async () => {
    const storage = memoryStorage();
    const record = JSON.stringify({ schema: 1, version: Number.MAX_SAFE_INTEGER, lines: [] });
    storage.items.set('afa.cart.guest', record);
    const carts = webStorageCartRepository(() => storage);
    await expect(carts.save(cartOf('guest', Number.MAX_SAFE_INTEGER, []))).rejects.toThrow(
      'cart version overflow',
    );
    expect(storage.items.get('afa.cart.guest')).toBe(record);
  });

  it('rejects when the storage refuses the write (a full quota, a blocked storage)', async () => {
    const storage: StorageLike = {
      getItem: () => null,
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
    };
    await expect(
      webStorageCartRepository(() => storage).save(cartOf('guest', 0, [])),
    ).rejects.toThrow('quota');
  });
});
