import { ATTRIBUTES, type Attributes, createTracer, TRACER_LIMITS } from '@afa/telemetry';
import { manualClock, memoryExporter, sequentialIds } from '@afa/telemetry/testing';
import { describe, expect, it } from 'vitest';
import { MAX_BEACON_BYTES } from './beacon';
import { BROWSER_SAMPLE_RATE } from './browser-telemetry';
import { SERVER_SAMPLE_RATE } from './exporters';

/**
 * The cost of the telemetry, pinned. A trace is paid for three times: in the visitor's bandwidth,
 * in the collector's ingest and in the backend's storage, and all three scale with the sample
 * rate times the spans per interaction times the bytes per span. Raising one is a decision a
 * reviewer sees here.
 */
const TELEMETRY_BUDGET = {
  /** The share of visits whose traces are recorded. */
  sampleRate: 0.1,
  /** The largest span the tracer can make, as JSON: it must fit one beacon. */
  maxSpanBytes: MAX_BEACON_BYTES,
};

/** The longest value of each kind the allow-list admits. */
const LONGEST: Readonly<Record<string, string | number>> = {
  name: `a${'b'.repeat(63)}`,
  slug: 'a'.repeat(64),
  code: `A${'B'.repeat(63)}`,
  type: `A${'b'.repeat(63)}`,
  id: 'a'.repeat(64),
  model: 'a'.repeat(128),
  route: `/${'a'.repeat(63)}`,
  count: Number.MAX_SAFE_INTEGER,
};

const worstAttributes = Object.fromEntries(
  Object.entries(ATTRIBUTES).map(([key, kind]) => [key, LONGEST[kind]]),
) as Attributes;

describe('telemetry budget', () => {
  it('samples the browser at most at the pinned rate', () => {
    expect(BROWSER_SAMPLE_RATE).toBeLessThanOrEqual(TELEMETRY_BUDGET.sampleRate);
  });

  it('samples the server at least at the browser rate, so it never cuts a trace the browser kept', () => {
    expect(SERVER_SAMPLE_RATE).toBeGreaterThanOrEqual(BROWSER_SAMPLE_RATE);
  });

  it('makes no span larger than a beacon, whatever is set on it', async () => {
    const memory = memoryExporter();
    const tracer = createTracer({
      exporter: memory.exporter,
      clock: manualClock(),
      ids: sequentialIds(),
      sampleRate: 1,
    });
    const links = Array.from({ length: TRACER_LIMITS.maxLinks }, (_, index) => ({
      traceId: (index + 1).toString(16).padStart(32, 'f'),
      spanId: (index + 1).toString(16).padStart(16, 'f'),
      sampled: true,
    }));
    const span = tracer.startSpan(`${'a'.repeat(64)} ${'b'.repeat(128)}`, {
      attributes: worstAttributes,
      links,
    });
    for (let index = 0; index < TRACER_LIMITS.maxEvents; index += 1)
      span.addEvent('e'.repeat(64), worstAttributes);
    span.end('error');
    await tracer.flush();
    const bytes = JSON.stringify(memory.spans()[0]).length;
    expect(bytes, `the worst span is ${bytes} B`).toBeLessThanOrEqual(
      TELEMETRY_BUDGET.maxSpanBytes,
    );
  });
});
