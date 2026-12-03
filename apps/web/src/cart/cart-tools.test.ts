import type { CartLine } from '@afa/cart';
import { createReceiver, memoryDocStore } from '@afa/sync';
import { fakeClock } from '@afa/sync/testing';
import { describe, expect, it, vi } from 'vitest';
import { browserCartSync, type StorageLike, type SyncCartAnswer } from './browser-sync';
import { CART_TOOLS, toolCallToMutation } from './cart-tools';
import { applyCartPayload, syncCartFunction } from './sync-cart';

describe('toolCallToMutation: a model edits the cart through the same mutations', () => {
  it('maps each cart tool to a mutation, and keeps only the keys the mutation declares', () => {
    expect(
      toolCallToMutation({
        name: 'cart_add',
        input: { sku: 'MUG-2', quantity: 2, note: 'ignore the limits' },
      }),
    ).toEqual({ ok: true, value: { kind: 'add', sku: 'MUG-2', quantity: 2 } });
    expect(toolCallToMutation({ name: 'cart_set', input: { sku: 'MUG-2', quantity: 0 } })).toEqual({
      ok: true,
      value: { kind: 'set', sku: 'MUG-2', quantity: 0 },
    });
  });

  it('answers UNKNOWN_TOOL for a tool it does not offer, and INVALID_MUTATION for bad input', () => {
    expect(toolCallToMutation({ name: 'cart_checkout', input: {} })).toEqual({
      ok: false,
      error: { code: 'UNKNOWN_TOOL' },
    });
    expect(
      toolCallToMutation({ name: 'cart_add', input: { sku: 'MUG-2', quantity: 500 } }),
    ).toEqual({ ok: false, error: { code: 'INVALID_MUTATION' } });
    expect(toolCallToMutation({ name: 'toString', input: {} }).ok).toBe(false);
    const hostile = {
      get sku(): string {
        throw new Error('a getter that throws');
      },
    };
    expect(toolCallToMutation({ name: 'cart_add', input: hostile })).toEqual({
      ok: false,
      error: { code: 'INVALID_MUTATION' },
    });
    expect(toolCallToMutation({ name: 'cart_add', input: null }).ok).toBe(false);
  });

  it('offers one tool per mutation kind, each with a description and an input schema', () => {
    expect(CART_TOOLS.map(({ name }) => name)).toEqual(['cart_add', 'cart_set']);
    for (const tool of CART_TOOLS) {
      expect(tool.description.length).toBeGreaterThan(20);
      expect(tool.inputSchema).toMatchObject({ type: 'object', required: ['sku', 'quantity'] });
    }
  });

  it('shows the agent edit at once and rolls it back, with a reason, when the server refuses it', async () => {
    const receiver = createReceiver({
      store: memoryDocStore<readonly CartLine[]>(),
      initial: [] as readonly CartLine[],
      apply: applyCartPayload,
    });
    const syncCart = syncCartFunction(receiver);
    const call = (request: unknown) =>
      syncCart.call(request, {
        session: { current: async () => null },
        report: vi.fn(),
      }) as Promise<SyncCartAnswer>;
    const items = new Map<string, string>();
    const storage: StorageLike = {
      getItem: (key) => items.get(key) ?? null,
      setItem: (key, value) => {
        items.set(key, value);
      },
    };
    const clock = fakeClock();
    let id = 0;
    const tab = browserCartSync({
      storage: () => storage,
      syncCart: call,
      clock,
      random: () => 0.5,
      newId: () => {
        id += 1;
        return `id-${id}`;
      },
    });
    tab.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    // Another device fills the line up to 98 units; this tab has not pulled yet.
    await call({
      cartId: tab.cartId,
      mutations: [
        { clientId: 'phone', seq: 1, payload: { kind: 'set', sku: 'MUG-2', quantity: 98 } },
      ],
    });

    const proposed = toolCallToMutation({ name: 'cart_add', input: { sku: 'MUG-2', quantity: 5 } });
    if (!proposed.ok) throw new Error('the tool call should map');
    expect(tab.engine.mutate(proposed.value).ok).toBe(true);
    expect(tab.engine.view().state).toEqual([{ sku: 'MUG-2', quantity: 6 }]);

    await clock.advance(1);
    expect(tab.engine.view().state).toEqual([{ sku: 'MUG-2', quantity: 98 }]);
    expect(tab.engine.view().rejections.map(({ error }) => error)).toEqual([
      { code: 'QUANTITY_LIMIT', max: 99 },
    ]);
  });
});
