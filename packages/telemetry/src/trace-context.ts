/**
 * The identity of a span as it crosses a boundary: a W3C Trace Context (Recommendation,
 * 2021-11-23). `sampled` is bit 0 of `trace-flags`: the caller's decision to record the trace.
 */
export type SpanContext = {
  /** 32 lowercase hex characters, not all zero. */
  readonly traceId: string;
  /** 16 lowercase hex characters, not all zero. */
  readonly spanId: string;
  readonly sampled: boolean;
};

const TRACE_ID = /^[0-9a-f]{32}$/;
const SPAN_ID = /^[0-9a-f]{16}$/;
/** `version-traceid-parentid-flags`: the 55 characters every version starts with. */
const HEADER = /^([0-9a-f]{2})-([0-9a-f]{32})-([0-9a-f]{16})-([0-9a-f]{2})$/;
const VERSION_00_LENGTH = 55;
/** Longer than any header worth reading: the regular expression never sees a huge string. */
export const MAX_TRACEPARENT_LENGTH = 512;

export function isTraceId(value: unknown): value is string {
  return typeof value === 'string' && TRACE_ID.test(value) && /[^0]/.test(value);
}

export function isSpanId(value: unknown): value is string {
  return typeof value === 'string' && SPAN_ID.test(value) && /[^0]/.test(value);
}

/**
 * Reads a `traceparent` header (or any value a client sent as one). It is untrusted input: a
 * value that is not exactly the format, upper-case hex, all-zero ids, version `ff`, a tail after
 * version 00, or more than `MAX_TRACEPARENT_LENGTH` characters is `null`, and the receiver starts
 * a new trace, as the Recommendation says. A later version is read by its version 00 fields when
 * what follows them starts with `-`. It never throws, and nothing it returns is the raw text:
 * a header written from a context holds only the checked fields.
 */
export function parseTraceparent(raw: unknown): SpanContext | null {
  if (typeof raw !== 'string' || raw.length > MAX_TRACEPARENT_LENGTH) return null;
  if (raw.length < VERSION_00_LENGTH) return null;
  const version = raw.slice(0, 2);
  if (
    version === '00'
      ? raw.length !== VERSION_00_LENGTH
      : raw[VERSION_00_LENGTH] !== undefined && raw[VERSION_00_LENGTH] !== '-'
  ) {
    return null;
  }
  const match = HEADER.exec(raw.slice(0, VERSION_00_LENGTH));
  if (match === null || version === 'ff') return null;
  const [, , traceId, spanId, flags] = match;
  if (!isTraceId(traceId) || !isSpanId(spanId) || flags === undefined) return null;
  return { traceId, spanId, sampled: (Number.parseInt(flags, 16) & 1) === 1 };
}

/** The version 00 header of a context: what a caller sends to the next service. */
export function formatTraceparent({ traceId, spanId, sampled }: SpanContext): string {
  return `00-${traceId}-${spanId}-${sampled ? '01' : '00'}`;
}
