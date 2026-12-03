import type { Attributes } from './attributes';
import type { SpanKind, SpanRecord, SpanStatus } from './tracer';

/** OTLP's enums are integers in JSON: `SpanKind` and `Status.StatusCode` of `trace.proto`. */
const KIND: Readonly<Record<SpanKind, number>> = { internal: 1, server: 2, client: 3 };
const STATUS: Readonly<Record<SpanStatus, number>> = { unset: 0, ok: 1, error: 2 };

type AnyValue = { readonly stringValue: string } | { readonly intValue: string };
type KeyValue = { readonly key: string; readonly value: AnyValue };

/** An int64 in OTLP/JSON is a decimal string; a whole millisecond is that string and six zeros. */
const nanos = (ms: number): string => (ms === 0 ? '0' : `${ms}000000`);

function keyValues(attributes: Attributes): KeyValue[] {
  return Object.entries(attributes).map(([key, value]) => ({
    key,
    value: typeof value === 'number' ? { intValue: String(value) } : { stringValue: String(value) },
  }));
}

/**
 * The OpenTelemetry adapter: spans as an OTLP/JSON `ExportTraceServiceRequest`, the body any
 * OpenTelemetry collector accepts at `POST /v1/traces` with `Content-Type: application/json`.
 * Ids stay hex (OTLP/JSON's exception to the protobuf JSON mapping), 64-bit integers are decimal
 * strings and enums are integers. The app keeps its own small tracer and speaks the standard
 * only at the edge, on the server.
 */
export function toOtlp(
  spans: readonly SpanRecord[],
  { service, scope }: { readonly service: string; readonly scope: string },
) {
  return {
    resourceSpans: [
      {
        resource: { attributes: [{ key: 'service.name', value: { stringValue: service } }] },
        scopeSpans: [
          {
            scope: { name: scope },
            spans: spans.map((span) => ({
              traceId: span.traceId,
              spanId: span.spanId,
              ...(span.parentSpanId === null ? {} : { parentSpanId: span.parentSpanId }),
              name: span.name,
              kind: KIND[span.kind],
              startTimeUnixNano: nanos(span.startMs),
              endTimeUnixNano: nanos(span.endMs),
              attributes: keyValues(span.attributes),
              droppedAttributesCount: span.dropped.attributes,
              events: span.events.map((event) => ({
                timeUnixNano: nanos(event.atMs),
                name: event.name,
                attributes: keyValues(event.attributes),
                droppedAttributesCount: event.dropped,
              })),
              droppedEventsCount: span.dropped.events,
              links: span.links.map(({ traceId, spanId }) => ({ traceId, spanId })),
              droppedLinksCount: span.dropped.links,
              status: { code: STATUS[span.status] },
            })),
          },
        ],
      },
    ],
  };
}
