import type { CartLine } from '@afa/cart';
import { createReceiver, memoryDocStore } from '@afa/sync';
import { fakeClock } from '@afa/sync/testing';
import { silentTracer } from '@afa/telemetry/testing';
import { describe, expect, it, vi } from 'vitest';
import { memoryStorage } from './__testing__/memory-storage';
import {
  browserCartSync,
  CART_ID_KEY,
  type StorageLike,
  type SyncCartAnswer,
} from './browser-sync';
import { applyCartPayload, syncCartFunction } from './sync-cart';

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
    tracer: silentTracer(),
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
      `afa.sync.${cartId}.old-tab`,
      JSON.stringify({
        schema: 1,
        confirmed: { version: 1, state: [{ sku: 'MUG-2', quantity: 1000 }] },
        pending: [],
      }),
    );
    expect(make(() => storage, server()).engine.view().state).toEqual([]);
  });

  it('keeps one outbox per tab: two tabs offline lose neither change, and a reload adopts both', async () => {
    const storage = memoryStorage();
    const clock = fakeClock();
    const offline = vi.fn(async (): Promise<SyncCartAnswer> => {
      throw new TypeError('Failed to fetch');
    });
    const tabA = make(() => storage, offline, clock);
    const tabB = make(() => storage, offline, clock);
    tabA.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    tabB.engine.mutate({ kind: 'add', sku: 'PAN-3', quantity: 1 });
    await clock.advance(1);
    tabA.engine.stop();
    tabB.engine.stop();

    const push = server();
    const reloaded = make(() => storage, push, clock);
    expect(reloaded.engine.view().state).toEqual([
      { sku: 'MUG-2', quantity: 1 },
      { sku: 'PAN-3', quantity: 1 },
    ]);
    reloaded.engine.sync();
    await clock.advance(1);
    expect(reloaded.engine.view()).toMatchObject({
      pending: [],
      confirmed: {
        state: [
          { sku: 'MUG-2', quantity: 1 },
          { sku: 'PAN-3', quantity: 1 },
        ],
      },
    });
    // It adopted the two outboxes: once its own is written, theirs are gone.
    expect([...storage.items.keys()].filter((key) => key.startsWith('afa.sync.'))).toEqual([
      `afa.sync.${reloaded.cartId}.${reloaded.clientId}`,
    ]);
  });

  it('does not erase the outbox of another tab when it saves its own', async () => {
    const storage = memoryStorage();
    const clock = fakeClock();
    const offline = vi.fn(async (): Promise<SyncCartAnswer> => {
      throw new TypeError('Failed to fetch');
    });
    // Both tabs are open before either changes the cart.
    const online = make(() => storage, server(), clock);
    const waiting = make(() => storage, offline, clock);
    waiting.engine.mutate({ kind: 'add', sku: 'PAN-3', quantity: 1 });
    online.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    expect(online.engine.view().pending).toEqual([]);
    waiting.engine.stop();
    const reloaded = make(() => storage, server(), clock);
    expect(reloaded.engine.view().pending.map(({ payload }) => payload.sku)).toContain('PAN-3');
  });

  it('removes the outboxes it adopted only once its own is written', async () => {
    const storage = memoryStorage();
    const clock = fakeClock();
    const offline = vi.fn(async (): Promise<SyncCartAnswer> => {
      throw new TypeError('Failed to fetch');
    });
    const before = make(() => storage, offline, clock);
    before.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    before.engine.stop();
    const left = `afa.sync.${before.cartId}.${before.clientId}`;
    const full = {
      ...storage,
      get length() {
        return storage.length;
      },
      setItem: () => {
        throw new DOMException('The quota has been exceeded.', 'QuotaExceededError');
      },
    };
    const after = make(() => full, offline, clock);
    after.engine.mutate({ kind: 'add', sku: 'PAN-3', quantity: 1 });
    expect(storage.items.has(left)).toBe(true);
  });
});
