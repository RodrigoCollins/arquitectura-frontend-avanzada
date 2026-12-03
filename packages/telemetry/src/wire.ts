import { redactAttributes } from './attributes';
import { isSpanId, isTraceId } from './trace-context';
import {
  EVENT_NAME,
  SPAN_NAME,
  type SpanEvent,
  type SpanKind,
  type SpanRecord,
  type SpanStatus,
  TRACER_LIMITS,
} from './tracer';

/** Spans one request from a browser may carry: a tracer's batch, not a dump. */
export const MAX_WIRE_SPANS = TRACER_LIMITS.maxBatch;
/** A span longer than this is a clock that jumped, not an interaction. */
export const MAX_SPAN_MS = 3_600_000;

/** A browser makes internal and client spans; a server span is the server's to make. */
const KINDS: ReadonlySet<unknown> = new Set<SpanKind>(['internal', 'client']);
/** Names only the server writes: a browser that sends one is forging the server's telemetry. */
const SERVER_NAMES = /^(?:server_function(?: |$)|incident$)/;
const STATUSES: ReadonlySet<unknown> = new Set<SpanStatus>(['unset', 'ok', 'error']);

const isTime = (value: unknown): value is number =>
  typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;

/** One span as a browser sent it, or `null`. Throws on a getter that throws: the caller guards. */
function spanFrom(raw: unknown): SpanRecord | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const { traceId, spanId, parentSpanId, name, kind, startMs, endMs, status } = raw as Record<
    string,
    unknown
  >;
  const { attributes, events, links, dropped } = raw as Record<string, unknown>;
  if (!isTraceId(traceId) || !isSpanId(spanId)) return null;
  if (parentSpanId !== null && !isSpanId(parentSpanId)) return null;
  if (typeof name !== 'string' || !SPAN_NAME.test(name) || SERVER_NAMES.test(name)) return null;
  if (!KINDS.has(kind) || !STATUSES.has(status)) return null;
  if (!isTime(startMs) || !isTime(endMs) || endMs < startMs || endMs - startMs > MAX_SPAN_MS) {
    return null;
  }
  if (!Array.isArray(events) || events.length > TRACER_LIMITS.maxEvents) return null;
  if (!Array.isArray(links) || links.length > TRACER_LIMITS.maxLinks) return null;
  if (typeof dropped !== 'object' || dropped === null) return null;
  const {
    attributes: lostAttributes,
    events: lostEvents,
    links: lostLinks,
  } = dropped as Record<string, unknown>;
  if (!isTime(lostAttributes) || !isTime(lostEvents) || !isTime(lostLinks)) return null;

  const read: SpanEvent[] = [];
  for (const event of events) {
    if (typeof event !== 'object' || event === null) return null;
    const {
      name: eventName,
      atMs,
      attributes: eventAttributes,
      dropped: eventDropped,
    } = event as Record<string, unknown>;
    if (typeof eventName !== 'string' || !EVENT_NAME.test(eventName) || !isTime(atMs)) return null;
    if (!isTime(eventDropped)) return null;
    const redacted = redactAttributes(eventAttributes);
    read.push({
      name: eventName,
      atMs,
      attributes: redacted.attributes,
      dropped: eventDropped + redacted.dropped,
    });
  }
  const linked: { traceId: string; spanId: string }[] = [];
  for (const link of links) {
    if (typeof link !== 'object' || link === null) return null;
    const { traceId: linkTrace, spanId: linkSpan } = link as Record<string, unknown>;
    if (!isTraceId(linkTrace) || !isSpanId(linkSpan)) return null;
    linked.push({ traceId: linkTrace, spanId: linkSpan });
  }
  const redacted = redactAttributes(attributes);
  return {
    traceId,
    spanId,
    parentSpanId: parentSpanId === null ? null : (parentSpanId as string),
    name,
    kind: kind as SpanKind,
    startMs,
    endMs,
    status: status as SpanStatus,
    attributes: redacted.attributes,
    events: read,
    links: linked,
    dropped: {
      attributes: lostAttributes + redacted.dropped,
      events: lostEvents,
      links: lostLinks,
    },
  };
}

/**
 * The spans of a batch a browser sent. Telemetry from a browser is untrusted input, like a form
 * post (chapter 6): anyone can send this request. Each span is read on its own, every field
 * checked and the attributes read again through the allow-list; a span it cannot read, or one
 * that claims to be the server's (a server kind, a server function or an incident), is rejected
 * alone and counted. At most `MAX_WIRE_SPANS`. It never throws.
 */
export function spansFrom(raw: unknown): {
  readonly spans: readonly SpanRecord[];
  readonly rejected: number;
} {
  let entries: unknown[];
  let total: number;
  try {
    if (!Array.isArray(raw)) return { spans: [], rejected: 1 };
    total = raw.length;
    entries = raw.slice(0, MAX_WIRE_SPANS);
  } catch {
    // A proxy whose traps throw: no batch.
    return { spans: [], rejected: 1 };
  }
  let rejected = total - entries.length;
  const spans: SpanRecord[] = [];
  for (const entry of entries) {
    let span: SpanRecord | null;
    try {
      span = spanFrom(entry);
    } catch {
      span = null;
    }
    if (span === null) rejected += 1;
    else spans.push(span);
  }
  return { spans, rejected };
}
