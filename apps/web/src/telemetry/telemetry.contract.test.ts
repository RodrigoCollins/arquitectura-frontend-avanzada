import { FALLBACK_TYPE } from '@afa/registry';
import { ATTRIBUTES, formatTraceparent, isAttributeValue, type SpanRecord } from '@afa/telemetry';
import type { MemoryExporter } from '@afa/telemetry/testing';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { syncCart } from '../app/actions';
import { reportFallback, reportRemoteUnavailable } from '../page-builder/report-fallback';
import { pluginFallbackReporter } from '../plugin-host/report-plugin-fallback';
import { serverFunctions } from '../server-functions';
import { serve } from '../server-functions/serve';
import * as telemetry from './server-telemetry';

vi.mock('next/cache', () => ({ updateTag: vi.fn(), cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('next/headers', () => ({ draftMode: vi.fn(async () => ({ isEnabled: false })) }));
// The server's tracer, with an exporter that keeps what it receives: deterministic, in memory.
vi.mock('./server-telemetry', async () => {
  const { createTracer } = await import('@afa/telemetry');
  const { manualClock, memoryExporter, sequentialIds } = await import('@afa/telemetry/testing');
  const memory = memoryExporter();
  return {
    memory,
    serverTracer: createTracer({
      exporter: memory.exporter,
      clock: manualClock(),
      ids: sequentialIds(),
      sampleRate: 1,
    }),
  };
});

const { memory, serverTracer } = telemetry as typeof telemetry & {
  readonly memory: MemoryExporter;
};

/** What a request carries that telemetry must never: a bearer capability, a pseudonymous id. */
const CART_ID = '7d1f0c3e-5b8a-4c2d-9e6f-0a1b2c3d4e5f';
const CLIENT_ID = 'c0ffee00-1234-4abc-8def-001122334455';
const parent = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), sampled: true };

async function exported(): Promise<readonly SpanRecord[]> {
  await serverTracer.flush();
  return memory.spans();
}

/** The redaction contract, on everything the server exported. */
function expectOnlyListedFields(spans: readonly SpanRecord[]) {
  const listed = Object.keys(ATTRIBUTES);
  for (const span of spans) {
    for (const attributes of [span.attributes, ...span.events.map((event) => event.attributes)]) {
      for (const [key, value] of Object.entries(attributes)) {
        expect(listed, `${span.name}: ${key} is not in ATTRIBUTES`).toContain(key);
        expect(isAttributeValue(key, value), `${span.name}: ${key}=${String(value)}`).toBe(true);
      }
    }
  }
}

beforeEach(() => memory.clear());

describe('telemetry contract', () => {
  it('answers every server function inside one server span named after it', async () => {
    for (const fn of Object.values(serverFunctions)) await serve(fn, {});
    const servers = (await exported()).filter(({ kind }) => kind === 'server');
    expect(
      servers.map(({ name, attributes }) => [name, attributes['afa.fn'], attributes['afa.policy']]),
      'Forgotten: every Server Action goes through serve, which runs the server function inside its span (AGENTS.md, "Observability")',
    ).toEqual(
      Object.values(serverFunctions).map((fn) => [
        `server_function ${fn.name}`,
        fn.name,
        fn.policy.name,
      ]),
    );
  });

  it('continues the browser trace in the server function: the Server Action passes the traceparent on', async () => {
    const answer = await syncCart({ cartId: CART_ID, mutations: [] }, formatTraceparent(parent));
    expect(answer.ok).toBe(true);
    expect(await exported()).toMatchObject([
      { name: 'server_function syncCart', traceId: parent.traceId, parentSpanId: parent.spanId },
    ]);
  });

  it('exports no field outside the allow-list, and nothing the request carried', async () => {
    await syncCart(
      {
        cartId: CART_ID,
        mutations: [
          { clientId: CLIENT_ID, seq: 1, payload: { kind: 'add', sku: 'MUG-2', quantity: 1 } },
          { clientId: CLIENT_ID, seq: 2, payload: { kind: 'add', sku: 'MUG-2', quantity: 500 } },
        ],
      },
      formatTraceparent(parent),
    );
    await serve(serverFunctions.quoteCart, { lines: [{ sku: 'ana@example.com', quantity: 1 }] });
    const spans = await exported();
    expect(spans.length).toBeGreaterThan(0);
    expectOnlyListedFields(spans);
    const text = JSON.stringify(spans);
    for (const secret of [CART_ID, CLIENT_ID, 'ana@example.com', 'MUG-2'])
      expect(text).not.toContain(secret);
  });

  it('records every fallback the app reports: a block, a remote, a plugin', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    reportFallback({
      type: FALLBACK_TYPE,
      reason: { kind: 'unknown-type', type: 'heroo' },
      raw: { email: 'ana@example.com' },
    });
    reportRemoteUnavailable('reviews', 'ENOENT');
    pluginFallbackReporter(serverTracer)({
      plugin: 'share',
      slot: 'page.actions',
      stage: 'render',
      message: 'token=abc',
    });
    const spans = await exported();
    expect(
      spans.map(({ name, status }) => [name, status]),
      'Forgotten: a fallback reporter records its event (apps/web/src/telemetry/fallback-events.ts)',
    ).toEqual([
      ['fallback.block', 'error'],
      ['fallback.remote', 'error'],
      ['fallback.plugin', 'error'],
    ]);
    expectOnlyListedFields(spans);
    expect(JSON.stringify(spans)).not.toMatch(/ana@example\.com|token=abc/);
  });
});
