import {
  applyMutation,
  type CartLine,
  type CartMutation,
  MAX_LINES,
  MAX_QUANTITY,
  type MutationError,
} from '@afa/cart';
import { createSyncEngine, type Transport } from '@afa/sync';
import { fakeClock } from '@afa/sync/testing';
import { describe, expect, it } from 'vitest';
import { cartPortOf } from './cart-port';

/** A server that never answers: the island sees only the optimistic view. */
const silent: Transport<readonly CartLine[], CartMutation, MutationError> = () =>
  new Promise(() => {});

const engineOf = (limits = {}) =>
  createSyncEngine<readonly CartLine[], CartMutation, MutationError>({
    clientId: 'tab-1',
    initial: [],
    apply: applyMutation,
    transport: silent,
    clock: fakeClock(),
    random: () => 0.5,
    limits,
  });

describe('cartPortOf: the island port over the sync engine', () => {
  it('adds one unit at once and answers the quantity the view now shows', async () => {
    const cart = cartPortOf(engineOf());
    expect(await cart.quantityOf('MUG-2')).toBe(0);
    expect(await cart.add('MUG-2')).toEqual({ ok: true, quantity: 1 });
    expect(await cart.add('MUG-2')).toEqual({ ok: true, quantity: 2 });
    expect(await cart.add('PAN-3')).toEqual({ ok: true, quantity: 1 });
    expect(await cart.quantityOf('MUG-2')).toBe(2);
  });

  it('turns the domain errors into the reasons the island shows', async () => {
    const cart = cartPortOf(engineOf({ maxPending: 1000 }));
    for (let index = 0; index < MAX_LINES; index += 1) await cart.add(`SKU-${index}`);
    expect(await cart.add('MUG-2')).toEqual({ ok: false, reason: 'full' });
    for (let index = 1; index < MAX_QUANTITY; index += 1) await cart.add('SKU-0');
    expect(await cart.add('SKU-0')).toEqual({ ok: false, reason: 'limit' });
    expect(await cart.add('not a sku')).toEqual({ ok: false, reason: 'unavailable' });
  });

  it('answers unavailable when the outbox is full or the engine stopped', async () => {
    const full = cartPortOf(engineOf({ maxPending: 1 }));
    await full.add('MUG-2');
    expect(await full.add('MUG-2')).toEqual({ ok: false, reason: 'unavailable' });
    const engine = engineOf();
    engine.stop();
    expect(await cartPortOf(engine).add('MUG-2')).toEqual({ ok: false, reason: 'unavailable' });
  });
});
