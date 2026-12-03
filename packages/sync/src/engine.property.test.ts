import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createSyncEngine, type Transport } from './engine';
import { memoryDocStore } from './memory-doc-store';
import type { Mutation, Result } from './protocol';
import { createReceiver } from './receiver';
import { fakeClock, simulatedNetwork } from './testing';

/**
 * A log that holds at most `CAPACITY` entries: every applied mutation appends its tag, so a
 * mutation applied twice shows as a repeated tag, and a lost one as a missing tag.
 */
const CAPACITY = 8;
type Log = readonly string[];
type Append = { readonly tag: string };
type Full = { readonly code: 'FULL' };
const append = (log: Log, { tag }: Append): Result<Log, Full> =>
  log.length >= CAPACITY
    ? { ok: false, error: { code: 'FULL' } }
    : { ok: true, value: [...log, tag] };

const step = fc.oneof(
  fc.record({ kind: fc.constant('mutate' as const), client: fc.nat(1) }),
  fc.record({ kind: fc.constant('advance' as const), ms: fc.integer({ min: 0, max: 1500 }) }),
  fc.record({
    kind: fc.constantFrom('partition', 'heal', 'lose', 'duplicate', 'sync') as fc.Arbitrary<
      'partition' | 'heal' | 'lose' | 'duplicate' | 'sync'
    >,
    client: fc.nat(1),
  }),
);

describe('two engines and one server, over any schedule of network faults', () => {
  it('converge on the server state, with every mutation applied once or rolled back', async () => {
    await fc.assert(
      fc.asyncProperty(
        fc.array(step, { maxLength: 60 }),
        fc.array(fc.integer({ min: 1, max: 300 }), { minLength: 1, maxLength: 20 }),
        async (steps, latencies) => {
          const clock = fakeClock();
          const receiver = createReceiver({
            store: memoryDocStore<Log>(),
            initial: [],
            apply: append,
          });
          let hop = 0;
          const clients = [0, 1].map((index) => {
            const network = simulatedNetwork({
              clock,
              server: (mutations: readonly Mutation<Append>[]) => receiver.push('log', mutations),
              // Random latencies: requests of the two clients, and a late answer and its
              // retry, arrive in any order.
              latency: () => latencies[hop++ % latencies.length] ?? 1,
            });
            const transport: Transport<Log, Append, Full> = async (mutations) => {
              const answer = await network.send(mutations);
              if (!answer.ok) throw new Error(answer.error.code);
              return { status: 'answered', answer: answer.value };
            };
            const engine = createSyncEngine<Log, Append, Full>({
              clientId: `client-${index}`,
              initial: [],
              apply: append,
              transport,
              clock,
              random: () => 0.5,
              limits: { timeoutMs: 400, maxRejections: 1000, maxPending: 1000 },
            });
            return { network, engine, made: [] as string[] };
          });

          let tags = 0;
          for (const action of steps) {
            if (action.kind === 'advance') {
              await clock.advance(action.ms);
              continue;
            }
            const client = clients[action.client];
            if (client === undefined) continue;
            if (action.kind === 'mutate') {
              const tag = `t${tags++}`;
              if (client.engine.mutate({ tag }).ok) client.made.push(tag);
            }
            if (action.kind === 'partition') client.network.partition();
            if (action.kind === 'heal') client.network.heal();
            if (action.kind === 'lose') client.network.loseNextAnswer();
            if (action.kind === 'duplicate') client.network.duplicateNextRequest();
            if (action.kind === 'sync') client.engine.sync();
          }

          // The network heals; both engines sync until nothing is pending.
          for (const { network } of clients) network.heal();
          for (let round = 0; round < 50; round += 1) {
            for (const { engine } of clients) engine.sync();
            await clock.advance(60_000);
            if (clients.every(({ engine }) => engine.view().pending.length === 0)) break;
          }
          for (const { engine } of clients) engine.sync();
          await clock.advance(60_000);

          const server = await receiver.push('log', []);
          if (!server.ok) throw new Error('the server answered CONFLICT to a pull');
          const log = server.value.snapshot.state;
          // Applied at most once.
          expect(new Set(log).size).toBe(log.length);
          for (const { engine, made } of clients) {
            const view = engine.view();
            // Converged: nothing pending, the view is the server's state.
            expect(view.pending).toEqual([]);
            expect(view.state).toEqual(log);
            // Nothing lost: each mutation it made was applied or rolled back, never both.
            const rolledBack = view.rejections.map(({ mutation }) => mutation.payload.tag);
            for (const tag of made)
              expect(log.includes(tag) !== rolledBack.includes(tag)).toBe(true);
          }
        },
      ),
      { numRuns: 100 },
    );
  }, 30_000);
});
