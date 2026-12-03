import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { manualClock, memoryExporter, sequentialIds } from './testing';
import { createTracer, type SpanRecord } from './tracer';
import { MAX_WIRE_SPANS, spansFrom } from './wire';

const valid: SpanRecord = {
  traceId: 'a'.repeat(32),
  spanId: 'b'.repeat(16),
  parentSpanId: null,
  name: 'sync.push',
  kind: 'client',
  startMs: 1_000,
  endMs: 1_040,
  status: 'ok',
  attributes: { 'afa.sync.batch': 2 },
  events: [{ name: 'sync.reset', atMs: 1_039, attributes: {}, dropped: 0 }],
  links: [{ traceId: 'c'.repeat(32), spanId: 'd'.repeat(16) }],
  dropped: { attributes: 0, events: 0, links: 0 },
};

describe('spansFrom', () => {
  it('reads back what a tracer exported, through JSON', async () => {
    const memory = memoryExporter();
    const tracer = createTracer({
      exporter: memory.exporter,
      clock: manualClock(),
      ids: sequentialIds(),
      sampleRate: 1,
    });
    const span = tracer.startSpan('interaction cart.add', { attributes: { 'afa.outcome': 'ok' } });
    span.addEvent('sync.rejected', { 'afa.outcome': 'QUANTITY_LIMIT' });
    span.end('ok');
    await tracer.flush();
    expect(spansFrom(JSON.parse(JSON.stringify(memory.spans())))).toEqual({
      spans: memory.spans(),
      rejected: 0,
    });
  });

  it('re-reads the attributes through the allow-list: a client may send anything', () => {
    const sent = [
      {
        ...valid,
        attributes: { 'afa.sync.batch': 2, 'user.email': 'ana@example.com' },
        events: [{ name: 'sync.reset', atMs: 1_039, attributes: { cartId: 'c-1' }, dropped: 0 }],
      },
    ];
    const { spans } = spansFrom(sent);
    expect(spans[0]?.attributes).toEqual({ 'afa.sync.batch': 2 });
    expect(spans[0]?.events[0]?.attributes).toEqual({});
    expect(spans[0]?.dropped).toEqual({ attributes: 1, events: 0, links: 0 });
    expect(spans[0]?.events[0]?.dropped).toBe(1);
  });

  it.each([
    ['a bad trace id', { traceId: 'A'.repeat(32) }],
    ['a bad parent id', { parentSpanId: 'xyz' }],
    ['a name that is free text', { name: 'checkout for ana@example.com' }],
    ['an unknown kind', { kind: 'producer' }],
    ['a server span: a browser never makes one', { kind: 'server' }],
    ['the name of a server function span', { name: 'server_function publishBlock' }],
    ['the name of an incident', { name: 'incident' }],
    ['an unknown status', { status: 'fine' }],
    ['an end before the start', { endMs: 999 }],
    ['a span longer than an hour', { endMs: 1_000 + 3_600_001 }],
    ['a time that is not a number', { startMs: '1000' }],
    ['a count of losses that is not one', { dropped: 3 }],
    ['too many events', { events: Array.from({ length: 17 }, () => valid.events[0]) }],
    ['a bad event', { events: [{ name: 'Reset!', atMs: 1, attributes: {}, dropped: 0 }] }],
  ])('rejects a span with %s, alone', (_, change) => {
    expect(spansFrom([valid, { ...valid, ...change }])).toEqual({ spans: [valid], rejected: 1 });
  });

  it('reads at most MAX_WIRE_SPANS, and nothing from what is not an array', () => {
    const many = Array.from({ length: MAX_WIRE_SPANS + 5 }, () => valid);
    expect(spansFrom(many)).toEqual({ spans: many.slice(0, MAX_WIRE_SPANS), rejected: 5 });
    expect(spansFrom({ length: 3 })).toEqual({ spans: [], rejected: 1 });
    expect(spansFrom(null)).toEqual({ spans: [], rejected: 1 });
  });

  it('never throws, whatever arrives', () => {
    const hostile = new Proxy([], {
      get: () => {
        throw new Error('trap');
      },
    });
    expect(spansFrom(hostile)).toEqual({ spans: [], rejected: 1 });
    fc.assert(fc.property(fc.anything(), (raw) => void spansFrom(raw)));
    fc.assert(
      fc.property(
        fc.array(fc.dictionary(fc.constantFrom(...Object.keys(valid)), fc.anything())),
        (raw) => void spansFrom(raw.map((entry) => ({ ...valid, ...entry }))),
      ),
    );
  });
});
