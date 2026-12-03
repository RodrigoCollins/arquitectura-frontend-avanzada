import { describe, expect, it } from 'vitest';
import { type Cart, cartOf, MAX_LINES, MAX_QUANTITY } from '../cart';
import type { CartRepository } from '../ports';

const LONGEST_ID = 'c'.repeat(64);

/** Saves and expects `saved`: the cases below that need a stored cart start from here. */
async function saved(repository: CartRepository, cart: Cart): Promise<Cart> {
  const result = await repository.save(cart);
  if (result.status !== 'saved') throw new Error(`expected saved, got ${result.status}`);
  return result.cart;
}

/**
 * The behaviour every `CartRepository` adapter shares, whatever it stores in. Call it from the
 * adapter's own test file with a factory that returns an empty repository each time; the
 * adapters contract (`adapters.contract.test.ts`) fails while an adapter does not.
 *
 * It checks what one caller observes in sequence. Whether a save is atomic against a concurrent
 * one is a property of the store behind the adapter, and no unit test proves it.
 */
export function cartRepositoryContract(
  name: string,
  make: () => CartRepository | Promise<CartRepository>,
): void {
  describe(`${name} meets the CartRepository contract`, () => {
    it('answers null for a cart it never stored, also under an id an object would inherit', async () => {
      const repository = await make();
      for (const id of ['c-1', 'constructor', '__proto__', 'toString']) {
        expect(await repository.load(id), id).toBeNull();
      }
    });

    it('stores a new cart at version 1 and loads it back, its lines in order', async () => {
      const repository = await make();
      const cart = cartOf('c-1', 0, [
        { sku: 'PAN-3', quantity: 1 },
        { sku: 'MUG-2', quantity: 2 },
      ]);
      const stored = await saved(repository, cart);
      expect(stored).toEqual({ ...cart, version: 1 });
      expect(await repository.load('c-1')).toEqual(stored);
    });

    it('stores the next version over the stored one, and an empty cart too', async () => {
      const repository = await make();
      const first = await saved(repository, cartOf('c-1', 0, [{ sku: 'MUG-2', quantity: 1 }]));
      const second = await saved(repository, cartOf('c-1', first.version, []));
      expect(second).toEqual({ id: 'c-1', version: 2, lines: [] });
      expect(await repository.load('c-1')).toEqual(second);
    });

    it('answers conflict for a version that is not the stored one, and keeps the stored cart', async () => {
      const repository = await make();
      const first = await saved(repository, cartOf('c-1', 0, [{ sku: 'MUG-2', quantity: 1 }]));
      await saved(repository, cartOf('c-1', first.version, [{ sku: 'MUG-2', quantity: 2 }]));
      for (const version of [0, first.version, first.version + 5]) {
        const stale = cartOf('c-1', version, [{ sku: 'PAN-3', quantity: 9 }]);
        expect(await repository.save(stale), `version ${version}`).toEqual({ status: 'conflict' });
      }
      expect(await repository.load('c-1')).toEqual(
        cartOf('c-1', 2, [{ sku: 'MUG-2', quantity: 2 }]),
      );
    });

    it('keeps carts apart by id, including ids an object would inherit', async () => {
      const repository = await make();
      const ids = ['c', 'c-1', '__proto__', 'constructor', LONGEST_ID];
      for (const [index, id] of ids.entries()) {
        await saved(repository, cartOf(id, 0, [{ sku: 'MUG-2', quantity: index + 1 }]));
      }
      for (const [index, id] of ids.entries()) {
        expect((await repository.load(id))?.lines, id).toEqual([
          { sku: 'MUG-2', quantity: index + 1 },
        ]);
      }
      expect(await repository.load('c-2')).toBeNull();
    });

    it('keeps its own copy: changing a saved or a loaded object changes nothing stored', async () => {
      const repository = await make();
      // A JavaScript caller may hand over an object that is not frozen.
      const loose = { id: 'c-1', version: 0, lines: [{ sku: 'MUG-2', quantity: 1 }] };
      const stored = await saved(repository, loose);
      loose.lines.push({ sku: 'PAN-3', quantity: 1 });
      const loaded = await repository.load('c-1');
      expect(loaded).toEqual(stored);
      expect(loaded?.lines).toEqual([{ sku: 'MUG-2', quantity: 1 }]);
      expect(Object.isFrozen(loaded)).toBe(true);
      expect(Object.isFrozen(loaded?.lines)).toBe(true);
    });

    it('stores a full cart: MAX_LINES lines of MAX_QUANTITY each', async () => {
      const repository = await make();
      const lines = Array.from({ length: MAX_LINES }, (_, index) => ({
        sku: `SKU-${index}`,
        quantity: MAX_QUANTITY,
      }));
      const stored = await saved(repository, cartOf('c-1', 0, lines));
      expect(await repository.load('c-1')).toEqual(stored);
      expect(JSON.parse(JSON.stringify(stored))).toEqual(stored);
    });
  });
}
