import type { CartLine } from '@afa/cart';
import { createReceiver, memoryDocStore } from '@afa/sync';
import { fakeClock } from '@afa/sync/testing';
import { describe, expect, it, vi } from 'vitest';
import {
  browserCartSync,
  CART_ID_KEY,
  type StorageLike,
  type SyncCartAnswer,
} from './browser-sync';
import { applyCartPayload, syncCartFunction } from './sync-cart';

/** The part of `localStorage` the root uses, over a `Map`: no DOM in the unit suite. */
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

/** The server function of the app, called in-process the way the Server Action calls it. */
function server() {
  const fn = syncCartFunction(
    createReceiver({
      store: memoryDocStore<readonly CartLine[]>(),
      initial: [] as readonly CartLine[],
      apply: applyCartPayload,
    }),
  );
  return (request: unknown) =>
    fn.call(request, {
      session: { current: async () => null },
      report: vi.fn(),
    }) as Promise<SyncCartAnswer>;
}

let ids = 0;
const make = (
  storage: () => StorageLike,
  syncCart: (request: unknown) => Promise<SyncCartAnswer>,
  clock = fakeClock(),
) =>
  browserCartSync({
    storage,
    syncCart,
    clock,
    random: () => 0.5,
    newId: () => {
      ids += 1;
      return `id-${ids}`;
    },
  });

describe('browserCartSync: the browser composition root of the cart sync', () => {
  it('keeps one cart id per browser, made once', () => {
    const storage = memoryStorage();
    const first = make(() => storage, server());
    const second = make(() => storage, server());
    expect(first.cartId).toMatch(/^id-\d+$/);
    expect(second.cartId).toBe(first.cartId);
    expect(storage.items.get(CART_ID_KEY)).toBe(first.cartId);
    expect(second.clientId).not.toBe(first.clientId);
  });

  it('replaces a stored cart id that is not one', () => {
    const storage = memoryStorage();
    storage.items.set(CART_ID_KEY, '<script>');
    expect(make(() => storage, server()).cartId).toMatch(/^id-\d+$/);
  });

  it('syncs a mutation with the server function, and keeps the outbox across a reload', async () => {
    const storage = memoryStorage();
    const clock = fakeClock();
    const push = server();
    const offline = vi.fn(async () => {
      throw new TypeError('Failed to fetch');
    });
    const first = make(() => storage, offline, clock);
    first.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    expect(first.engine.view().status).toBe('waiting');
    first.engine.stop();

    const second = make(() => storage, push, clock);
    expect(second.engine.view().state).toEqual([{ sku: 'MUG-2', quantity: 1 }]);
    second.engine.sync();
    await clock.advance(1);
    expect(second.engine.view()).toMatchObject({
      pending: [],
      confirmed: { version: 1, state: [{ sku: 'MUG-2', quantity: 1 }] },
    });
  });

  it('drops a batch the server refuses as invalid input, and retries one it failed to process', async () => {
    const clock = fakeClock();
    const refused = vi.fn(
      async (): Promise<SyncCartAnswer> => ({
        ok: false,
        error: { code: 'INVALID_INPUT', issues: [] },
      }),
    );
    const cart = make(() => memoryStorage(), refused, clock);
    cart.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    expect(cart.engine.view().rejections).toHaveLength(1);

    const failing = vi.fn(
      async (): Promise<SyncCartAnswer> => ({
        ok: false,
        error: { code: 'INTERNAL', errorId: 'err-1' },
      }),
    );
    const retried = make(() => memoryStorage(), failing, clock);
    retried.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    expect(retried.engine.view()).toMatchObject({ status: 'waiting', pending: [{ seq: 1 }] });
  });

  it('works in memory when the browser blocks the storage', () => {
    const blocked = () => {
      throw new DOMException('The operation is insecure.', 'SecurityError');
    };
    const cart = make(blocked, server());
    expect(cart.cartId).toMatch(/^id-\d+$/);
    expect(cart.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 }).ok).toBe(true);
  });

  it('reads the outbox it stored as untrusted: a forged line is no outbox', () => {
    const storage = memoryStorage();
    const { cartId } = make(() => storage, server());
    storage.items.set(
      `afa.sync.${cartId}`,
      JSON.stringify({
        schema: 1,
        confirmed: { version: 1, state: [{ sku: 'MUG-2', quantity: 1000 }] },
        pending: [],
      }),
    );
    expect(make(() => storage, server()).engine.view().state).toEqual([]);
  });
});
