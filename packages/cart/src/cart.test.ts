import { describe, expect, it } from 'vitest';
import {
  addItem,
  emptyCart,
  isCartId,
  isSku,
  itemCount,
  linesFrom,
  MAX_LINES,
  MAX_QUANTITY,
  nextVersion,
  removeItem,
  setQuantity,
} from './cart';

const cart = emptyCart('c-1');

const unwrap = <T>(result: { ok: true; value: T } | { ok: false; error: unknown }): T => {
  if (!result.ok) throw new Error(`expected a value, got ${JSON.stringify(result.error)}`);
  return result.value;
};

describe('the cart model', () => {
  it('starts empty at version 0, frozen', () => {
    expect(cart).toEqual({ id: 'c-1', version: 0, lines: [] });
    expect(Object.isFrozen(cart)).toBe(true);
    expect(Object.isFrozen(cart.lines)).toBe(true);
  });

  it('adds a line, and adds to the quantity of a line it already has', () => {
    const one = unwrap(addItem(cart, 'MUG-2', 2));
    const two = unwrap(addItem(one, 'MUG-2', 3));
    expect(two.lines).toEqual([{ sku: 'MUG-2', quantity: 5 }]);
    expect(one.lines).toEqual([{ sku: 'MUG-2', quantity: 2 }]);
    expect(Object.isFrozen(two.lines[0])).toBe(true);
  });

  it('keeps the lines in the order they were first added', () => {
    let next = cart;
    for (const sku of ['PAN-3', 'MUG-2', 'PAN-3', 'BOARD-4']) next = unwrap(addItem(next, sku, 1));
    expect(next.lines.map((line) => line.sku)).toEqual(['PAN-3', 'MUG-2', 'BOARD-4']);
  });

  it('never changes the id or the version: the repository owns the version', () => {
    const next = unwrap(addItem({ ...cart, version: 7 }, 'MUG-2', 1));
    expect(next.id).toBe('c-1');
    expect(next.version).toBe(7);
  });

  it('refuses a SKU the catalog could not have', () => {
    for (const sku of ['', 'mug-2', 'MUG 2', 'MU', 'A'.repeat(33), '__proto__']) {
      expect(addItem(cart, sku, 1)).toEqual({ ok: false, error: { code: 'INVALID_SKU' } });
    }
  });

  it('refuses a quantity that is not a whole number from 1 to MAX_QUANTITY', () => {
    for (const quantity of [0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY, MAX_QUANTITY + 1]) {
      expect(addItem(cart, 'MUG-2', quantity)).toEqual({
        ok: false,
        error: { code: 'INVALID_QUANTITY', max: MAX_QUANTITY },
      });
    }
  });

  it('refuses an add that would take a line over MAX_QUANTITY', () => {
    const full = unwrap(addItem(cart, 'MUG-2', MAX_QUANTITY));
    expect(addItem(full, 'MUG-2', 1)).toEqual({
      ok: false,
      error: { code: 'QUANTITY_LIMIT', max: MAX_QUANTITY },
    });
  });

  it('refuses a new line when the cart holds MAX_LINES, but still adds to a line it has', () => {
    let full = cart;
    for (let index = 0; index < MAX_LINES; index += 1) {
      full = unwrap(addItem(full, `SKU-${index}`, 1));
    }
    expect(addItem(full, 'MUG-2', 1)).toEqual({
      ok: false,
      error: { code: 'CART_FULL', max: MAX_LINES },
    });
    expect(unwrap(addItem(full, 'SKU-0', 1)).lines[0]).toEqual({ sku: 'SKU-0', quantity: 2 });
  });

  it('sets the quantity of a line, and removes it at 0', () => {
    const one = unwrap(addItem(unwrap(addItem(cart, 'MUG-2', 2)), 'PAN-3', 1));
    expect(unwrap(setQuantity(one, 'MUG-2', 9)).lines).toEqual([
      { sku: 'MUG-2', quantity: 9 },
      { sku: 'PAN-3', quantity: 1 },
    ]);
    expect(unwrap(setQuantity(one, 'MUG-2', 0)).lines).toEqual([{ sku: 'PAN-3', quantity: 1 }]);
    expect(setQuantity(one, 'KNIFE-5', 1)).toEqual({ ok: false, error: { code: 'NOT_IN_CART' } });
    expect(setQuantity(one, 'MUG-2', 100)).toEqual({
      ok: false,
      error: { code: 'INVALID_QUANTITY', max: MAX_QUANTITY },
    });
  });

  it('removes a line, and says when the cart does not have it', () => {
    const one = unwrap(addItem(cart, 'MUG-2', 2));
    expect(unwrap(removeItem(one, 'MUG-2')).lines).toEqual([]);
    expect(removeItem(one, 'PAN-3')).toEqual({ ok: false, error: { code: 'NOT_IN_CART' } });
  });

  it('counts the items, not the lines', () => {
    const two = unwrap(addItem(unwrap(addItem(cart, 'MUG-2', 2)), 'PAN-3', 3));
    expect(itemCount(two)).toBe(5);
  });

  it('accepts the ids a device or a browser would use, and nothing else', () => {
    expect(isCartId('guest')).toBe(true);
    expect(isCartId('3f0c9a52-6f5e-4c8e-9a51-6b1d2c1f9e10')).toBe(true);
    for (const id of ['', 'a/b', '../carts', 'a'.repeat(65), 42, null]) {
      expect(isCartId(id)).toBe(false);
    }
    expect(isSku('KETTLE-1')).toBe(true);
    expect(isSku(42)).toBe(false);
  });
});

describe('nextVersion', () => {
  it('counts up, and throws rather than write a version no adapter could read back', () => {
    expect(nextVersion(0)).toBe(1);
    expect(nextVersion(41)).toBe(42);
    expect(() => nextVersion(Number.MAX_SAFE_INTEGER)).toThrow('cart version overflow');
  });
});

describe('linesFrom: lines from untrusted data', () => {
  it('copies valid lines into frozen ones, leaving undeclared keys out', () => {
    const result = linesFrom([{ sku: 'MUG-2', quantity: 2, price: 1 }]);
    expect(result).toEqual({ ok: true, value: [{ sku: 'MUG-2', quantity: 2 }] });
    expect(Object.isFrozen(unwrap(result)[0])).toBe(true);
  });

  it('refuses what is not a list of valid lines', () => {
    const invalid = [
      null,
      'MUG-2',
      { sku: 'MUG-2', quantity: 1 },
      [null],
      [{ sku: 'MUG-2' }],
      [{ sku: 'mug', quantity: 1 }],
      [{ sku: 'MUG-2', quantity: '2' }],
      Array.from({ length: MAX_LINES + 1 }, (_, index) => ({ sku: `SKU-${index}`, quantity: 1 })),
    ];
    for (const raw of invalid) {
      expect(linesFrom(raw).ok, JSON.stringify(raw)).toBe(false);
    }
  });

  it('reads an array by index, never through its own iterator, so the limit holds', () => {
    const raw: unknown[] = [];
    Object.defineProperty(raw, Symbol.iterator, {
      *value() {
        for (let index = 0; index < 500; index += 1) yield { sku: `SKU-${index}`, quantity: 99 };
      },
    });
    expect(linesFrom(raw)).toEqual({ ok: true, value: [] });
  });

  it('refuses two lines of one SKU: the stored cart has one line per SKU', () => {
    expect(
      linesFrom([
        { sku: 'MUG-2', quantity: 1 },
        { sku: 'MUG-2', quantity: 1 },
      ]),
    ).toEqual({ ok: false, error: { code: 'DUPLICATE_SKU' } });
  });

  it('refuses, without throwing, data whose getters throw', () => {
    const hostile = [
      Object.defineProperty({}, 'sku', {
        enumerable: true,
        get() {
          throw new Error('getter');
        },
      }),
    ];
    expect(linesFrom(hostile)).toEqual({ ok: false, error: { code: 'INVALID_LINES' } });
    const proxy = new Proxy([], {
      get() {
        throw new Error('trap');
      },
    });
    expect(linesFrom(proxy)).toEqual({ ok: false, error: { code: 'INVALID_LINES' } });
  });
});
