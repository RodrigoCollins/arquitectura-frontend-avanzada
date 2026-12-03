import { describe, expect, it, vi } from 'vitest';
import { manualClock, memoryExporter, sequentialIds } from './testing';
import { createTracer, type TracerConfig } from './tracer';

const setup = (overrides: Partial<TracerConfig> = {}) => {
  const memory = memoryExporter();
  const clock = manualClock();
  const tracer = createTracer({
    exporter: memory.exporter,
    clock,
    ids: sequentialIds(),
    sampleRate: 1,
    ...overrides,
  });
  return { memory, clock, tracer };
};

describe('createTracer', () => {
  it('records a span with its attributes, events and status, and exports it on flush', async () => {
    const { memory, clock, tracer } = setup();
    const span = tracer.startSpan('server_function syncCart', {
      kind: 'server',
      attributes: { 'afa.fn': 'syncCart' },
    });
    clock.advance(12);
    span.addEvent('incident', { 'afa.error_id': 'err-1' });
    span.setAttributes({ 'afa.outcome': 'INTERNAL' });
    span.end('error');
    await tracer.flush();
    expect(memory.spans()).toEqual([
      {
        traceId: '00000000000000000000000000000001',
        spanId: '0000000000000002',
        parentSpanId: null,
        name: 'server_function syncCart',
        kind: 'server',
        startMs: 1_000_000,
        endMs: 1_000_012,
        status: 'error',
        attributes: { 'afa.fn': 'syncCart', 'afa.outcome': 'INTERNAL' },
        events: [
          {
            name: 'incident',
            atMs: 1_000_012,
            attributes: { 'afa.error_id': 'err-1' },
            dropped: 0,
          },
        ],
        links: [],
        dropped: { attributes: 0, events: 0, links: 0 },
      },
    ]);
  });

  it('continues the trace of a parent context, and keeps its sampling decision', async () => {
    const { memory, tracer } = setup({ sampleRate: 0 });
    const parent = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), sampled: true };
    tracer.startSpan('child', { parent }).end();
    tracer.startSpan('ignored', { parent: { ...parent, sampled: false } }).end();
    await tracer.flush();
    expect(
      memory.spans().map(({ name, traceId, parentSpanId }) => ({ name, traceId, parentSpanId })),
    ).toEqual([{ name: 'child', traceId: 'a'.repeat(32), parentSpanId: 'b'.repeat(16) }]);
  });

  it('decides again for a remote parent: its flag is a claim, the trace id is checked against the rate', () => {
    const { tracer } = setup({ sampleRate: 0.1 });
    // The low 32 bits of the trace id decide: 0x00000001 is under one in ten, 0xffffffff is not.
    const honest = { traceId: `${'a'.repeat(24)}00000001`, spanId: 'b'.repeat(16), sampled: true };
    const forced = { traceId: `${'a'.repeat(24)}ffffffff`, spanId: 'b'.repeat(16), sampled: true };
    expect(tracer.startSpan('a', { parent: honest, remote: true }).context.sampled).toBe(true);
    expect(tracer.startSpan('a', { parent: forced, remote: true }).context.sampled).toBe(false);
    expect(
      tracer.startSpan('a', { parent: { ...honest, sampled: false }, remote: true }).context
        .sampled,
    ).toBe(false);
    // A parent of this process is trusted: its decision was this tracer's.
    expect(tracer.startSpan('a', { parent: forced }).context.sampled).toBe(true);
  });

  it('samples a new trace by its id: the same id, the same decision, in every service', () => {
    const { tracer } = setup({
      sampleRate: 0.5,
      ids: { traceId: () => `${'0'.repeat(16)}${'f'.repeat(16)}`, spanId: () => '1'.repeat(16) },
    });
    expect(tracer.startSpan('a').context.sampled).toBe(false);
    const low = setup({
      sampleRate: 0.5,
      ids: { traceId: () => `${'f'.repeat(16)}${'0'.repeat(15)}1`, spanId: () => '1'.repeat(16) },
    });
    expect(low.tracer.startSpan('a').context.sampled).toBe(true);
  });

  it('propagates an unsampled context without recording anything', async () => {
    const { memory, tracer } = setup({ sampleRate: 0 });
    const span = tracer.startSpan('interaction cart.add');
    expect(span.context.sampled).toBe(false);
    span.setAttributes({ 'afa.outcome': 'ok' });
    span.end();
    await tracer.flush();
    expect(memory.spans()).toEqual([]);
  });

  it('records an error or a fallback whatever the sampling, in the trace it belongs to', async () => {
    const { memory, tracer } = setup({ sampleRate: 0 });
    const parent = tracer.startSpan('push').context;
    tracer.record('fallback.remote', { parent, attributes: { 'afa.remote': 'reviews' } });
    await tracer.flush();
    expect(memory.spans()).toMatchObject([
      {
        name: 'fallback.remote',
        traceId: parent.traceId,
        parentSpanId: parent.spanId,
        status: 'error',
        attributes: { 'afa.remote': 'reviews' },
      },
    ]);
  });

  it('drops what the allow-list does not name, and counts it on the span', async () => {
    const { memory, tracer } = setup();
    const span = tracer.startSpan('a', {
      attributes: { 'afa.fn': 'syncCart', email: 'ana@example.com' } as never,
    });
    span.addEvent('Bad Name with spaces');
    span.end();
    await tracer.flush();
    expect(memory.spans()[0]).toMatchObject({
      attributes: { 'afa.fn': 'syncCart' },
      events: [],
      dropped: { attributes: 1, events: 1, links: 0 },
    });
  });

  it('replaces a span name that is not one with a constant: a name is never free text', async () => {
    const { memory, tracer } = setup();
    tracer.startSpan('GET /cart?email=ana@example.com').end();
    await tracer.flush();
    expect(memory.spans()[0]?.name).toBe('invalid_name');
  });

  it('ends a span once: a second end is ignored', async () => {
    const { memory, clock, tracer } = setup();
    const span = tracer.startSpan('a');
    span.end('ok');
    clock.advance(5);
    span.end('error');
    span.setAttributes({ 'afa.outcome': 'LATE' });
    await tracer.flush();
    expect(memory.spans()).toHaveLength(1);
    expect(memory.spans()[0]).toMatchObject({ status: 'ok', attributes: {} });
  });

  it('bounds everything: events and links per span, spans waiting for export', async () => {
    const { memory, tracer } = setup({ limits: { maxQueue: 3, maxEvents: 2, maxLinks: 1 } });
    const links = [1, 2, 3].map((n) => ({
      traceId: `${n}`.padStart(32, '0'),
      spanId: `${n}`.padStart(16, '0'),
      sampled: true,
    }));
    const span = tracer.startSpan('a', { links });
    for (let index = 0; index < 5; index += 1) span.addEvent('tick');
    span.end();
    for (let index = 0; index < 5; index += 1) tracer.startSpan('b').end();
    expect(tracer.stats()).toEqual({ queued: 3, dropped: 3, failedExports: 0 });
    await tracer.flush();
    expect(memory.spans()[0]).toMatchObject({
      events: [{ name: 'tick' }, { name: 'tick' }],
      dropped: { attributes: 0, events: 3, links: 2 },
    });
    expect(memory.spans()[0]?.links).toEqual([
      { traceId: links[0]?.traceId, spanId: links[0]?.spanId },
    ]);
    expect(memory.spans()).toHaveLength(3);
  });

  it('exports in batches of at most maxBatch', async () => {
    const batches: number[] = [];
    const { tracer } = setup({
      exporter: (spans) => void batches.push(spans.length),
      limits: { maxBatch: 2 },
    });
    for (let index = 0; index < 5; index += 1) tracer.startSpan('a').end();
    await tracer.flush();
    expect(batches).toEqual([2, 2, 1]);
  });

  it('flushes by itself flushDelayMs after the first span ends', async () => {
    const { memory, clock, tracer } = setup({ limits: { flushDelayMs: 1000 } });
    tracer.startSpan('a').end();
    clock.advance(999);
    await Promise.resolve();
    expect(memory.spans()).toHaveLength(0);
    clock.advance(1);
    await vi.waitFor(() => expect(memory.spans()).toHaveLength(1));
  });

  it('never lets telemetry break the app: an exporter that throws or rejects loses its batch, counted', async () => {
    const throwing = setup({
      exporter: () => {
        throw new Error('collector down');
      },
    });
    throwing.tracer.startSpan('a').end();
    await expect(throwing.tracer.flush()).resolves.toBeUndefined();
    expect(throwing.tracer.stats()).toEqual({ queued: 0, dropped: 1, failedExports: 1 });
    const rejecting = setup({ exporter: () => Promise.reject(new Error('503')) });
    rejecting.tracer.startSpan('a').end();
    await expect(rejecting.tracer.flush()).resolves.toBeUndefined();
    expect(rejecting.tracer.stats().failedExports).toBe(1);
  });

  it('never throws when a port does: broken ids and a broken clock give a span that records nothing', async () => {
    const { memory, tracer } = setup({
      ids: {
        traceId: () => {
          throw new Error('no entropy');
        },
        spanId: () => 'not hex',
      },
      clock: {
        now: () => {
          throw new Error('no clock');
        },
        after: () => {
          throw new Error('no timers');
        },
      },
    });
    const span = tracer.startSpan('a');
    expect(span.context.sampled).toBe(false);
    expect(span.context.traceId).toMatch(/^[0-9a-f]{32}$/);
    span.end();
    tracer.record('fallback.block');
    await tracer.flush();
    expect(memory.spans()).toEqual([]);
  });

  it('keeps whole milliseconds: OTLP times are integers', async () => {
    const { memory, tracer } = setup({ clock: { now: () => 1_000.7, after: () => () => {} } });
    tracer.startSpan('a').end();
    await tracer.flush();
    expect(memory.spans()[0]).toMatchObject({ startMs: 1_000, endMs: 1_000 });
  });

  it('forwards spans made elsewhere under the same bounds: the queue, the batches, the count of losses', async () => {
    const batches: number[] = [];
    const { tracer } = setup({
      exporter: (spans) => void batches.push(spans.length),
      limits: { maxQueue: 3, maxBatch: 2 },
    });
    const made = {
      traceId: 'a'.repeat(32),
      spanId: 'b'.repeat(16),
      parentSpanId: null,
      name: 'sync.push',
      kind: 'client' as const,
      startMs: 1,
      endMs: 2,
      status: 'ok' as const,
      attributes: {},
      events: [],
      links: [],
      dropped: { attributes: 0, events: 0, links: 0 },
    };
    tracer.forward([made, made, made, made, made]);
    expect(tracer.stats()).toEqual({ queued: 3, dropped: 2, failedExports: 0 });
    await tracer.flush();
    expect(batches).toEqual([2, 1]);
  });
});
