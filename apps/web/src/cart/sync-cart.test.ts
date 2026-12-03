import { applyMutation, type CartLine } from '@afa/cart';
import type { ServerRuntime } from '@afa/server-functions';
import { createReceiver, type DocStore, LIMITS, memoryDocStore } from '@afa/sync';
import { describe, expect, it, vi } from 'vitest';
import { applyCartPayload, syncCartFunction } from './sync-cart';

const receiverOf = (store: DocStore<readonly CartLine[]> = memoryDocStore()) =>
  createReceiver({ store, initial: [] as readonly CartLine[], apply: applyCartPayload });
const syncCart = syncCartFunction(receiverOf());

/** Nobody signed in: a cart id is a capability, as at the edge (chapter 7). */
const runtime = (): ServerRuntime<never> => ({
  session: { current: async () => null },
  report: vi.fn(),
  errorId: () => 'err-1',
});

const add = (seq: number, sku = 'MUG-2') => ({
  clientId: 'tab-1',
  seq,
  payload: { kind: 'add', sku, quantity: 1 },
});

describe('syncCart: the receiver behind a server function', () => {
  it('is public: the cart of a visitor who never signed in', () => {
    expect(syncCart.policy.name).toBe('public');
  });

  it('applies the mutations and answers the cart at its version, with one outcome each', async () => {
    const result = await syncCart.call({ cartId: 'c-1', mutations: [add(1), add(2)] }, runtime());
    expect(result).toEqual({
      ok: true,
      value: {
        snapshot: { version: 2, state: [{ sku: 'MUG-2', quantity: 2 }] },
        outcomes: [
          { clientId: 'tab-1', seq: 1, status: 'applied' },
          { clientId: 'tab-1', seq: 2, status: 'applied' },
        ],
      },
    });
  });

  it('answers a replay as a duplicate: a retry after a lost answer adds nothing', async () => {
    const fn = syncCartFunction(receiverOf());
    await fn.call({ cartId: 'c-1', mutations: [add(1)] }, runtime());
    const again = await fn.call({ cartId: 'c-1', mutations: [add(1)] }, runtime());
    expect(again).toMatchObject({
      ok: true,
      value: {
        snapshot: { version: 1, state: [{ sku: 'MUG-2', quantity: 1 }] },
        outcomes: [{ status: 'duplicate' }],
      },
    });
  });

  it('rejects a payload the domain does not know, alone: the rest of the batch applies', async () => {
    const fn = syncCartFunction(receiverOf());
    const result = await fn.call(
      {
        cartId: 'c-1',
        mutations: [
          { clientId: 'tab-1', seq: 1, payload: { kind: 'empty', sku: 'MUG-2', quantity: 1 } },
          add(2),
        ],
      },
      runtime(),
    );
    expect(result).toMatchObject({
      ok: true,
      value: {
        snapshot: { state: [{ sku: 'MUG-2', quantity: 1 }] },
        outcomes: [
          { seq: 1, status: 'rejected', error: { code: 'INVALID_MUTATION' } },
          { seq: 2, status: 'applied' },
        ],
      },
    });
  });

  it('keeps each cart id apart', async () => {
    const fn = syncCartFunction(receiverOf());
    await fn.call({ cartId: 'c-1', mutations: [add(1)] }, runtime());
    const other = await fn.call({ cartId: 'c-2', mutations: [] }, runtime());
    expect(other).toEqual({
      ok: true,
      value: { snapshot: { version: 0, state: [] }, outcomes: [] },
    });
  });

  it('bounds the input before the receiver sees it', async () => {
    const tooMany = Array.from({ length: LIMITS.batchSize + 1 }, (_, index) => add(index + 1));
    for (const raw of [
      { cartId: 'c-1', mutations: tooMany },
      { cartId: 'not a cart id', mutations: [] },
      { cartId: 'c-1', mutations: [{ ...add(1), clientId: '' }] },
      { cartId: 'c-1', mutations: [{ ...add(1), clientId: 'x'.repeat(65) }] },
      { cartId: 'c-1', mutations: [add(0)] },
      { cartId: 'c-1', mutations: [add(1.5)] },
      {
        cartId: 'c-1',
        mutations: [{ ...add(1), payload: { kind: 'add', sku: 'x'.repeat(33), quantity: 1 } }],
      },
      null,
    ]) {
      const result = await syncCart.call(raw, runtime());
      expect(result.ok || result.error.code).toBe('INVALID_INPUT');
    }
  });

  it('answers INTERNAL with an id when the store fails, never its message', async () => {
    const failing = syncCartFunction(
      receiverOf({
        load: async () => {
          throw new Error('redis://admin:hunter2@cache');
        },
        save: async () => false,
      }),
    );
    const context = runtime();
    const result = await failing.call({ cartId: 'c-1', mutations: [add(1)] }, context);
    expect(result).toEqual({ ok: false, error: { code: 'INTERNAL', errorId: 'err-1' } });
    expect(JSON.stringify(result)).not.toContain('hunter2');
    expect(context.report).toHaveBeenCalledOnce();
  });
});

describe('applyCartPayload: the same rule as the browser', () => {
  it('applies what applyMutation applies, and reads the payload as untrusted', () => {
    const payload = { kind: 'add', sku: 'MUG-2', quantity: 1 } as const;
    expect(applyCartPayload([], payload)).toEqual(applyMutation([], payload));
    expect(applyCartPayload([], { kind: 'add', sku: 'MUG-2', quantity: 100 })).toEqual({
      ok: false,
      error: { code: 'INVALID_MUTATION' },
    });
  });
});
