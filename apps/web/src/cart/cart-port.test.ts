import { cartCommands, MAX_LINES, MAX_QUANTITY, memoryCartRepository } from '@afa/cart';
import { describe, expect, it } from 'vitest';
import { cartPortOf } from './cart-port';

const portOf = () => cartPortOf(cartCommands({ carts: memoryCartRepository() }));

describe('cartPortOf: the island port over the cart commands', () => {
  it('adds one unit and answers the quantity of that product', async () => {
    const cart = portOf();
    expect(await cart.quantityOf('MUG-2')).toBe(0);
    expect(await cart.add('MUG-2')).toEqual({ ok: true, quantity: 1 });
    expect(await cart.add('MUG-2')).toEqual({ ok: true, quantity: 2 });
    expect(await cart.add('PAN-3')).toEqual({ ok: true, quantity: 1 });
    expect(await cart.quantityOf('MUG-2')).toBe(2);
  });

  it('turns the domain errors into the reasons the island shows', async () => {
    const cart = portOf();
    for (let index = 0; index < MAX_LINES; index += 1) await cart.add(`SKU-${index}`);
    expect(await cart.add('MUG-2')).toEqual({ ok: false, reason: 'full' });
    for (let index = 1; index < MAX_QUANTITY; index += 1) await cart.add('SKU-0');
    expect(await cart.add('SKU-0')).toEqual({ ok: false, reason: 'limit' });
    expect(await cart.add('not a sku')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('answers unavailable when the storage fails, instead of rejecting into an event handler', async () => {
    const cart = cartPortOf(
      cartCommands({
        carts: {
          load: async () => {
            throw new Error('SecurityError');
          },
          save: async () => ({ status: 'conflict' }),
        },
      }),
    );
    expect(await cart.add('MUG-2')).toEqual({ ok: false, reason: 'unavailable' });
    expect(await cart.quantityOf('MUG-2')).toBe(0);
  });
});
