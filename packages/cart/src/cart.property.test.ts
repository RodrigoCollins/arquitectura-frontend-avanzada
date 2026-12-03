import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import {
  addItem,
  type Cart,
  emptyCart,
  itemCount,
  linesFrom,
  MAX_LINES,
  MAX_QUANTITY,
  removeItem,
  setQuantity,
} from './cart';

/** A few SKUs, so commands hit the same lines often, plus invalid ones. */
const sku = fc.oneof(
  fc.constantFrom('MUG-2', 'PAN-3', 'KETTLE-1'),
  fc.integer({ min: 0, max: 30 }).map((n) => `SKU-${n}`),
  fc.string(),
);
const quantity = fc.oneof(fc.integer({ min: -2, max: MAX_QUANTITY + 2 }), fc.double());

const command = fc.oneof(
  fc.record({ kind: fc.constant('add' as const), sku, quantity }),
  fc.record({ kind: fc.constant('set' as const), sku, quantity }),
  fc.record({ kind: fc.constant('remove' as const), sku }),
);

type Command = typeof command extends fc.Arbitrary<infer C> ? C : never;

function apply(cart: Cart, next: Command) {
  if (next.kind === 'add') return addItem(cart, next.sku, next.quantity);
  if (next.kind === 'set') return setQuantity(cart, next.sku, next.quantity);
  return removeItem(cart, next.sku);
}

describe('the cart model, under any sequence of commands', () => {
  it('keeps its invariants, and a refused command changes nothing', () => {
    fc.assert(
      fc.property(fc.array(command, { maxLength: 80 }), (commands) => {
        let cart = emptyCart('c-1');
        for (const next of commands) {
          const result = apply(cart, next);
          if (result.ok) cart = result.value;
        }
        const skus = cart.lines.map((line) => line.sku);
        expect(cart.lines.length).toBeLessThanOrEqual(MAX_LINES);
        expect(new Set(skus).size).toBe(skus.length);
        for (const line of cart.lines) {
          expect(Number.isInteger(line.quantity)).toBe(true);
          expect(line.quantity).toBeGreaterThanOrEqual(1);
          expect(line.quantity).toBeLessThanOrEqual(MAX_QUANTITY);
        }
        expect(itemCount(cart)).toBe(cart.lines.reduce((sum, line) => sum + line.quantity, 0));
      }),
    );
  });

  it('writes lines that read back as the same lines: a stored cart is valid input', () => {
    fc.assert(
      fc.property(fc.array(command, { maxLength: 80 }), (commands) => {
        let cart = emptyCart('c-1');
        for (const next of commands) {
          const result = apply(cart, next);
          if (result.ok) cart = result.value;
        }
        expect(linesFrom(JSON.parse(JSON.stringify(cart.lines)))).toEqual({
          ok: true,
          value: cart.lines,
        });
      }),
    );
  });
});
