import type { CartLine } from '@afa/cart';
import { createReceiver, memoryDocStore } from '@afa/sync';
import { fakeClock } from '@afa/sync/testing';
import { createTracer } from '@afa/telemetry';
import { manualClock, memoryExporter, sequentialIds } from '@afa/telemetry/testing';
import { describe, expect, it, vi } from 'vitest';
import type { EditorPrincipal } from '../server-functions/policies';
import { tracedCall } from '../telemetry/traced-call';
import { memoryStorage } from './__testing__/memory-storage';
import { browserCartSync, type SyncCartAnswer } from './browser-sync';
import { cartPortOf } from './cart-port';
import { applyCartPayload, syncCartFunction } from './sync-cart';

const tracerWith = (memory = memoryExporter(), rate = 1) => ({
  memory,
  tracer: createTracer({
    exporter: memory.exporter,
    clock: manualClock(),
    ids: sequentialIds(),
    sampleRate: rate,
  }),
});

/** The app's server function behind `serve`'s span, in-process: what the Server Action runs. */
function tracedServer() {
  const server = tracerWith();
  // Server ids start far from the browser's, so the two never collide in one test.
  const ids = sequentialIds();
  for (let index = 0; index < 1_000; index += 1) ids.spanId();
  const tracer = createTracer({
    exporter: server.memory.exporter,
    clock: manualClock(),
    ids,
    sampleRate: 1,
  });
  const fn = syncCartFunction(
    createReceiver({
      store: memoryDocStore<readonly CartLine[]>(),
      initial: [] as readonly CartLine[],
      apply: applyCartPayload,
    }),
  );
  const runtime = {
    session: { current: async (): Promise<EditorPrincipal | null> => null },
    report: vi.fn(),
  };
  return {
    memory: server.memory,
    tracer,
    push: (request: unknown, trace?: unknown) =>
      tracedCall(fn, request, runtime, tracer, trace) as Promise<SyncCartAnswer>,
  };
}

let ids = 0;
const newId = () => {
  ids += 1;
  return `00000000-0000-4000-8000-${String(ids).padStart(12, '0')}`;
};

describe('the cart trace: one interaction, from the click to the receiver', () => {
  it('links the push to the click it carries, and the server function continues the push', async () => {
    const browser = tracerWith();
    const server = tracedServer();
    const clock = fakeClock();
    const storage = memoryStorage();
    const sync = browserCartSync({
      storage: () => storage,
      syncCart: server.push,
      clock,
      random: () => 0.5,
      newId,
      tracer: browser.tracer,
    });
    const port = cartPortOf(sync.engine, sync.interactions);

    expect(await port.add('MUG-2')).toEqual({ ok: true, quantity: 1 });
    await clock.advance(1);
    await browser.tracer.flush();
    await server.tracer.flush();

    const [click, push] = browser.memory.spans();
    expect(click).toMatchObject({
      name: 'interaction cart.add',
      status: 'ok',
      attributes: { 'afa.outcome': 'ok' },
    });
    expect(push).toMatchObject({
      name: 'sync.push',
      kind: 'client',
      status: 'ok',
      links: [{ traceId: click?.traceId, spanId: click?.spanId }],
      attributes: { 'afa.sync.batch': 1, 'afa.outcome': 'ok' },
    });
    expect(server.memory.spans()).toMatchObject([
      {
        name: 'server_function syncCart',
        traceId: push?.traceId,
        parentSpanId: push?.spanId,
        attributes: { 'afa.outcome': 'ok' },
      },
    ]);
    // Neither the cart id (a bearer capability) nor the client id leaves the browser in a span.
    const text = JSON.stringify([...browser.memory.spans(), ...server.memory.spans()]);
    expect(text).not.toContain(sync.cartId);
    expect(text).not.toContain(sync.clientId);
  });

  it('marks a push that did not get through as an error, by the class of what failed', async () => {
    const browser = tracerWith();
    const clock = fakeClock();
    const offline = async (): Promise<SyncCartAnswer> => {
      throw new TypeError('Failed to fetch https://example.com/?cart=secret');
    };
    const sync = browserCartSync({
      storage: () => memoryStorage(),
      syncCart: offline,
      clock,
      random: () => 0.5,
      newId,
      tracer: browser.tracer,
    });
    cartPortOf(sync.engine, sync.interactions);
    sync.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    await browser.tracer.flush();
    expect(browser.memory.spans()).toMatchObject([
      { name: 'sync.push', status: 'error', attributes: { 'error.type': 'TypeError' } },
    ]);
    expect(JSON.stringify(browser.memory.spans())).not.toContain('secret');
  });

  it('adds an event per mutation the server rejected, and records a reset whatever the sampling', async () => {
    const browser = tracerWith();
    const clock = fakeClock();
    let version = 5;
    const answers = vi.fn(async (request: unknown): Promise<SyncCartAnswer> => {
      const { mutations } = request as { mutations: { clientId: string; seq: number }[] };
      const answer: SyncCartAnswer = {
        ok: true,
        value: {
          snapshot: { version, state: [] },
          outcomes: mutations.map(({ clientId, seq }) => ({
            clientId,
            seq,
            status: 'rejected' as const,
            error: { code: 'QUANTITY_LIMIT' as const, max: 99 },
          })),
        },
      };
      version = 2; // The next answer comes from a store that forgot the cart.
      return answer;
    });
    const sync = browserCartSync({
      storage: () => memoryStorage(),
      syncCart: answers,
      clock,
      random: () => 0.5,
      newId,
      tracer: browser.tracer,
    });
    sync.engine.mutate({ kind: 'add', sku: 'MUG-2', quantity: 1 });
    await clock.advance(1);
    sync.engine.sync();
    await clock.advance(1);
    await browser.tracer.flush();
    const spans = browser.memory.spans();
    expect(spans[0]).toMatchObject({
      name: 'sync.push',
      events: [{ name: 'sync.rejected', attributes: { 'afa.outcome': 'QUANTITY_LIMIT' } }],
    });
    expect(spans.map(({ name }) => name)).toEqual(['sync.push', 'sync.reset', 'sync.push']);
    expect(spans[1]).toMatchObject({
      status: 'error',
      traceId: spans[2]?.traceId,
      parentSpanId: spans[2]?.spanId,
    });
  });
});
