import type { CartLine } from '@afa/cart';
import { createReceiver, memoryDocStore } from '@afa/sync';
import { fakeClock, simulatedNetwork } from '@afa/sync/testing';
import { silentTracer } from '@afa/telemetry/testing';
import fc from 'fast-check';
import { describe, expect, it, vi } from 'vitest';
import { memoryStorage } from './__testing__/memory-storage';
import { browserCartSync, type CartSync, type SyncCartAnswer } from './browser-sync';
import { applyCartPayload, syncCartFunction } from './sync-cart';

const tab = fc.nat(3);
const step = fc.oneof(
  { weight: 4, arbitrary: fc.record({ kind: fc.constant('add' as const), tab }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('partition' as const), tab }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('open' as const), tab }) },
  { weight: 2, arbitrary: fc.record({ kind: fc.constant('close' as const), tab }) },
  {
    weight: 2,
    arbitrary: fc.record({
      kind: fc.constant('advance' as const),
      ms: fc.integer({ min: 0, max: 2000 }),
    }),
  },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('heal' as const), tab }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('lose' as const), tab }) },
  { weight: 1, arbitrary: fc.record({ kind: fc.constant('sync' as const), tab }) },
);

describe('tabs of one browser, opened, closed and offline in any order', () => {
  it('lose no change and apply none twice: every add reaches the server once', async () => {
    await fc.assert(
      fc.asyncProperty(fc.array(step, { maxLength: 50 }), async (steps) => {
        const clock = fakeClock();
        const store = memoryDocStore<readonly CartLine[]>();
        const syncCart = syncCartFunction(
          createReceiver({ store, initial: [] as readonly CartLine[], apply: applyCartPayload }),
        );
        const server = (request: unknown) =>
          syncCart.call(request, {
            session: { current: async () => null },
            report: vi.fn(),
          }) as Promise<SyncCartAnswer>;
        const storage = memoryStorage();
        let ids = 0;
        const made: { clientId: string; seq: number }[] = [];
        const open = () => {
          const network = simulatedNetwork({ clock, server });
          const tab = browserCartSync({
            storage: () => storage,
            syncCart: (request) => network.send(request),
            clock,
            random: () => 0.5,
            tracer: silentTracer(),
            newId: () => {
              ids += 1;
              return `id-${ids}`;
            },
          });
          return { network, engine: tab.engine, cartId: tab.cartId };
        };
        /** Four slots: a tab is open in a slot, or the slot is empty. */
        const tabs: ({ network: ReturnType<typeof simulatedNetwork>; engine: CartSync } | null)[] =
          [open(), null, null, null];
        let skus = 0;

        for (const action of steps) {
          if (action.kind === 'advance') {
            await clock.advance(action.ms);
            continue;
          }
          if (action.kind === 'open') {
            if (tabs[action.tab] === null) tabs[action.tab] = open();
            continue;
          }
          const current = tabs[action.tab];
          if (current === undefined || current === null) continue;
          if (action.kind === 'add') {
            // A new product each time: an add applied twice shows as a quantity of 2.
            const added = current.engine.mutate({ kind: 'add', sku: `SKU-${skus++}`, quantity: 1 });
            if (added.ok) made.push(added.value);
          }
          if (action.kind === 'close') {
            current.engine.stop();
            tabs[action.tab] = null;
          }
          if (action.kind === 'partition') current.network.partition();
          if (action.kind === 'heal') current.network.heal();
          if (action.kind === 'lose') current.network.loseNextAnswer();
          if (action.kind === 'sync') current.engine.sync();
        }

        // Every tab closes; one last tab adopts what they left and syncs until nothing waits.
        for (const open of tabs) open?.engine.stop();
        const last = open();
        for (let round = 0; round < 20 && last.engine.view().pending.length > 0; round += 1) {
          last.engine.sync();
          await clock.advance(60_000);
        }
        last.engine.sync();
        await clock.advance(60_000);

        const doc = await store.load(last.cartId);
        const lines = doc?.state ?? [];
        // Applied at most once.
        expect(lines.filter(({ quantity }) => quantity !== 1)).toEqual([]);
        // Nothing lost: the server processed every change a tab accepted (applied or rejected).
        const marks = new Map(doc?.clients.map(({ id, lastSeq }) => [id, lastSeq]));
        for (const { clientId, seq } of made) {
          expect(marks.get(clientId) ?? 0, `${clientId}:${seq}`).toBeGreaterThanOrEqual(seq);
        }
        // Converged.
        expect(last.engine.view().pending).toEqual([]);
        expect(last.engine.view().state).toEqual(lines);
      }),
      { numRuns: 1000 },
    );
  }, 30_000);
});
