import { describe, expect, it } from 'vitest';
import { toOtlp } from './otlp';
import type { SpanRecord } from './tracer';

const span: SpanRecord = {
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  spanId: '00f067aa0ba902b7',
  parentSpanId: 'aaaaaaaaaaaaaaaa',
  name: 'server_function syncCart',
  kind: 'server',
  startMs: 1_764_000_000_000,
  endMs: 1_764_000_000_012,
  status: 'error',
  attributes: { 'afa.fn': 'syncCart', 'afa.sync.batch': 3 },
  events: [
    {
      name: 'incident',
      atMs: 1_764_000_000_011,
      attributes: { 'afa.error_id': 'e-1' },
      dropped: 0,
    },
  ],
  links: [{ traceId: 'c'.repeat(32), spanId: 'd'.repeat(16) }],
  dropped: { attributes: 2, events: 1, links: 0 },
};

describe('toOtlp', () => {
  it('writes an OTLP/JSON ExportTraceServiceRequest: hex ids, int64 as strings, enums as integers', () => {
    expect(toOtlp([span], { service: 'afa-web', scope: '@afa/telemetry' })).toEqual({
      resourceSpans: [
        {
          resource: { attributes: [{ key: 'service.name', value: { stringValue: 'afa-web' } }] },
          scopeSpans: [
            {
              scope: { name: '@afa/telemetry' },
              spans: [
                {
                  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
                  spanId: '00f067aa0ba902b7',
                  parentSpanId: 'aaaaaaaaaaaaaaaa',
                  name: 'server_function syncCart',
                  kind: 2,
                  startTimeUnixNano: '1764000000000000000',
                  endTimeUnixNano: '1764000000012000000',
                  attributes: [
                    { key: 'afa.fn', value: { stringValue: 'syncCart' } },
                    { key: 'afa.sync.batch', value: { intValue: '3' } },
                  ],
                  droppedAttributesCount: 2,
                  events: [
                    {
                      timeUnixNano: '1764000000011000000',
                      name: 'incident',
                      attributes: [{ key: 'afa.error_id', value: { stringValue: 'e-1' } }],
                      droppedAttributesCount: 0,
                    },
                  ],
                  droppedEventsCount: 1,
                  links: [{ traceId: 'c'.repeat(32), spanId: 'd'.repeat(16) }],
                  droppedLinksCount: 0,
                  status: { code: 2 },
                },
              ],
            },
          ],
        },
      ],
    });
  });

  it('leaves out the parent of a root span, and maps every kind and status', () => {
    const [root] =
      toOtlp([{ ...span, parentSpanId: null, kind: 'client', status: 'ok' }], {
        service: 's',
        scope: 'x',
      }).resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    expect(root).not.toHaveProperty('parentSpanId');
    expect(root).toMatchObject({ kind: 3, status: { code: 1 } });
    const [internal] =
      toOtlp([{ ...span, kind: 'internal', status: 'unset' }], { service: 's', scope: 'x' })
        .resourceSpans[0]?.scopeSpans[0]?.spans ?? [];
    expect(internal).toMatchObject({ kind: 1, status: { code: 0 } });
  });
});
