import type { SpanRecord } from '@afa/telemetry';
import { spansFrom } from '@afa/telemetry';
import { describe, expect, it, vi } from 'vitest';
import { beaconExporter, MAX_BEACON_BYTES } from './beacon';

const span = (n: number): SpanRecord => ({
  traceId: n.toString(16).padStart(32, '0'),
  spanId: n.toString(16).padStart(16, '0'),
  parentSpanId: null,
  name: 'interaction cart.add',
  kind: 'internal',
  startMs: 1_000,
  endMs: 1_001,
  status: 'ok',
  attributes: { 'afa.outcome': 'ok' },
  events: [],
  links: [],
  dropped: { attributes: 0, events: 0, links: 0 },
});

describe('beaconExporter', () => {
  it('sends the spans as the JSON the server reads back with spansFrom', () => {
    const send = vi.fn((_body: string) => true);
    beaconExporter(send)([span(1), span(2)]);
    expect(send).toHaveBeenCalledOnce();
    expect(spansFrom(JSON.parse(send.mock.calls[0]?.[0] ?? ''))).toEqual({
      spans: [span(1), span(2)],
      rejected: 0,
    });
  });

  it('splits a batch over MAX_BEACON_BYTES in halves, so no beacon is over the quota', () => {
    const sizes: number[] = [];
    const send = (body: string) => {
      sizes.push(body.length);
      return true;
    };
    const many = Array.from({ length: 200 }, (_, index) => span(index + 1));
    beaconExporter(send, 4_000)(many);
    expect(sizes.length).toBeGreaterThan(1);
    expect(Math.max(...sizes)).toBeLessThanOrEqual(4_000);
    expect(MAX_BEACON_BYTES).toBeLessThanOrEqual(65_536);
  });

  it('throws when the browser refuses the beacon, so the tracer counts the batch as lost', () => {
    expect(() => beaconExporter(() => false)([span(1)])).toThrow('refused');
    expect(() => beaconExporter(() => true, 10)([span(1)])).toThrow('larger');
  });

  it('sends the other half when one half of a split batch is refused', () => {
    const sent: number[] = [];
    let calls = 0;
    const send = (body: string) => {
      calls += 1;
      if (calls === 1) return false;
      sent.push(JSON.parse(body).length);
      return true;
    };
    const many = Array.from({ length: 4 }, (_, index) => span(index + 1));
    expect(() => beaconExporter(send, 600)(many)).toThrow('refused');
    expect(sent.reduce((sum, n) => sum + n, 0)).toBeGreaterThan(0);
  });
});
