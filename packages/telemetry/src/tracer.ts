import { type Attributes, redactAttributes } from './attributes';
import { isSpanId, isTraceId, type SpanContext } from './trace-context';

/** Time as a port, in milliseconds since the epoch: the host passes `Date.now` and `setTimeout`. */
export interface Clock {
  now(): number;
  /** Runs `run` once, `ms` from now. Returns what cancels it. */
  after(ms: number, run: () => void): () => void;
}

/** Randomness as a port: lowercase hex, 32 characters for a trace, 16 for a span. */
export interface Ids {
  traceId(): string;
  spanId(): string;
}

export type SpanKind = 'internal' | 'server' | 'client';
export type SpanStatus = 'unset' | 'ok' | 'error';

export type SpanEvent = {
  readonly name: string;
  readonly atMs: number;
  readonly attributes: Attributes;
  /** Attributes of the event left out: off the list or malformed. */
  readonly dropped: number;
};

/** What a span left out, by kind, as OTLP counts it: off the list, malformed or over a limit. */
export type Dropped = {
  readonly attributes: number;
  readonly events: number;
  readonly links: number;
};

/** A span as the exporter receives it: plain data, every field checked. */
export type SpanRecord = {
  readonly traceId: string;
  readonly spanId: string;
  readonly parentSpanId: string | null;
  readonly name: string;
  readonly kind: SpanKind;
  readonly startMs: number;
  readonly endMs: number;
  readonly status: SpanStatus;
  readonly attributes: Attributes;
  readonly events: readonly SpanEvent[];
  /** Other traces this one continues: the interactions a batched request carries. */
  readonly links: readonly { readonly traceId: string; readonly spanId: string }[];
  readonly dropped: Dropped;
};

/** Where finished spans go. It may throw or reject: the batch is lost, never the app. */
export type Exporter = (spans: readonly SpanRecord[]) => void | Promise<void>;

export type TracerLimits = {
  /** Spans waiting for export; one more is dropped and counted. */
  readonly maxQueue: number;
  /** Spans per call of the exporter. */
  readonly maxBatch: number;
  readonly maxEvents: number;
  readonly maxLinks: number;
  /** The queue is exported this long after the first span that waits in it. */
  readonly flushDelayMs: number;
};

export const TRACER_LIMITS: TracerLimits = Object.freeze({
  maxQueue: 512,
  maxBatch: 64,
  maxEvents: 16,
  maxLinks: 16,
  flushDelayMs: 5_000,
});

export type TracerConfig = {
  readonly exporter: Exporter;
  readonly clock: Clock;
  readonly ids: Ids;
  /** The share of new traces recorded, in [0, 1]. A child keeps its parent's decision. */
  readonly sampleRate: number;
  readonly limits?: Partial<TracerLimits>;
};

export interface Span {
  /** What a request to another service carries (`formatTraceparent`). */
  readonly context: SpanContext;
  setAttributes(attributes: Attributes): void;
  addEvent(name: string, attributes?: Attributes): void;
  /** Ends the span once; a later call, and anything after it, is ignored. */
  end(status?: SpanStatus): void;
}

export type SpanOptions = {
  /** The span this one continues: the caller's, read from a `traceparent`. `null`: a new trace. */
  readonly parent?: SpanContext | null;
  /**
   * The parent came from another process (a `traceparent` a caller sent): its sampled flag is a
   * claim. The span is sampled only if the flag says so and this tracer's rate agrees on the trace
   * id. Every tier samples by the same function of the id, so an honest caller whose rate is at
   * most this one is always agreed with, and a forged flag is not.
   */
  readonly remote?: boolean;
  readonly kind?: SpanKind;
  readonly attributes?: Attributes;
  readonly links?: readonly SpanContext[];
};

export interface Tracer {
  startSpan(name: string, options?: SpanOptions): Span;
  /**
   * An error or a fallback, recorded whatever the sampling decided, as a span with no duration
   * and the status `error`, in the trace of `parent` when there is one. Errors are rare and each
   * one matters; traces are many and a sample of them is enough.
   */
  record(
    name: string,
    options?: { readonly parent?: SpanContext | null; readonly attributes?: Attributes },
  ): void;
  /**
   * Queues spans another tracer made (a browser's, read through `spansFrom`) under this one's
   * bounds: the queue, the batches, the count of losses. A relay, not a pass-through: a flood of
   * requests fills the queue, never the exporter.
   */
  forward(spans: readonly SpanRecord[]): void;
  /** Exports what waits. It never rejects. */
  flush(): Promise<void>;
  stats(): { readonly queued: number; readonly dropped: number; readonly failedExports: number };
}

/** `kind name`: a lowercase operation, then at most one identifier. Never free text. */
export const SPAN_NAME = /^[a-z][a-z0-9_.]{0,63}(?: [A-Za-z0-9._:/[\]-]{1,128})?$/;
export const EVENT_NAME = /^[a-z][a-z0-9_.]{0,63}$/;
const INVALID_NAME = 'invalid_name';

/** A guarded call of a port: what it throws is `fallback`. */
function attempt<T>(run: () => T, fallback: T): T {
  try {
    return run();
  } catch {
    return fallback;
  }
}

/** The trace id's low 32 bits as a fraction of 2^32: the same decision for the same trace. */
function sampledBy(traceId: string, rate: number): boolean {
  if (!(rate > 0)) return false;
  if (rate >= 1) return true;
  return Number.parseInt(traceId.slice(24), 16) / 2 ** 32 < rate;
}

export function createTracer(config: TracerConfig): Tracer {
  const { exporter, clock, ids, sampleRate } = config;
  const limits: TracerLimits = { ...TRACER_LIMITS, ...config.limits };
  let queue: SpanRecord[] = [];
  let dropped = 0;
  let failedExports = 0;
  let scheduled = false;
  // When the ids port fails, a span still needs a context to propagate: a counter, never sampled.
  let fallbackCount = 0;
  const fallbackId = (length: number) => (++fallbackCount).toString(16).padStart(length, '0');

  const now = (): number | null => {
    const time = attempt(() => clock.now(), Number.NaN);
    // Whole milliseconds: OTLP's times are integers, and a fraction would not be one.
    return Number.isFinite(time) && time >= 0 ? Math.floor(time) : null;
  };
  const traceId = (): string | null => {
    const id = attempt(() => ids.traceId(), null);
    return isTraceId(id) ? id : null;
  };
  const spanId = (): string | null => {
    const id = attempt(() => ids.spanId(), null);
    return isSpanId(id) ? id : null;
  };

  const flush = async (): Promise<void> => {
    scheduled = false;
    while (queue.length > 0) {
      const batch = queue.slice(0, limits.maxBatch);
      queue = queue.slice(limits.maxBatch);
      try {
        await exporter(batch);
      } catch {
        // Not queued again: during an outage the queue would only grow. The loss is counted.
        failedExports += 1;
        dropped += batch.length;
      }
    }
  };

  const enqueue = (record: SpanRecord) => {
    if (queue.length >= limits.maxQueue) {
      dropped += 1;
      return;
    }
    queue.push(record);
    if (scheduled) return;
    scheduled = attempt(() => {
      clock.after(limits.flushDelayMs, () => void flush());
      return true;
    }, false);
  };

  const nameOf = (name: string) => (SPAN_NAME.test(name) ? name : INVALID_NAME);

  const startSpan = (name: string, options: SpanOptions = {}): Span => {
    const parent = options.parent ?? null;
    const newTrace = parent === null ? traceId() : parent.traceId;
    const id = spanId();
    const startMs = now();
    if (newTrace === null || id === null || startMs === null) {
      const context = parent ?? { traceId: fallbackId(32), spanId: fallbackId(16), sampled: false };
      return {
        context: { ...context, sampled: false },
        setAttributes() {},
        addEvent() {},
        end() {},
      };
    }
    const context: SpanContext = {
      traceId: newTrace,
      spanId: id,
      sampled:
        parent === null
          ? sampledBy(newTrace, sampleRate)
          : parent.sampled && (options.remote !== true || sampledBy(newTrace, sampleRate)),
    };
    if (!context.sampled) return { context, setAttributes() {}, addEvent() {}, end() {} };

    let attributes: Attributes = {};
    let lostAttributes = 0;
    let lostEvents = 0;
    const events: SpanEvent[] = [];
    let ended = false;
    const add = (raw: unknown) => {
      const redacted = redactAttributes(raw);
      attributes = { ...attributes, ...redacted.attributes };
      lostAttributes += redacted.dropped;
    };
    add(options.attributes);
    const given = options.links ?? [];
    const links = given
      .filter(({ traceId: t, spanId: s }) => isTraceId(t) && isSpanId(s))
      .slice(0, limits.maxLinks)
      .map(({ traceId: t, spanId: s }) => ({ traceId: t, spanId: s }));

    return {
      context,
      setAttributes(raw) {
        if (!ended) add(raw);
      },
      addEvent(eventName, raw) {
        const atMs = now();
        if (ended || atMs === null) return;
        if (!EVENT_NAME.test(eventName) || events.length >= limits.maxEvents) {
          lostEvents += 1;
          return;
        }
        const redacted = redactAttributes(raw);
        events.push({
          name: eventName,
          atMs,
          attributes: redacted.attributes,
          dropped: redacted.dropped,
        });
      },
      end(status = 'unset') {
        if (ended) return;
        ended = true;
        const endMs = now() ?? startMs;
        enqueue({
          traceId: context.traceId,
          spanId: context.spanId,
          parentSpanId: parent?.spanId ?? null,
          name: nameOf(name),
          kind: options.kind ?? 'internal',
          startMs,
          endMs: Math.max(endMs, startMs),
          status,
          attributes,
          events,
          links,
          dropped: {
            attributes: lostAttributes,
            events: lostEvents,
            links: given.length - links.length,
          },
        });
      },
    };
  };

  return {
    startSpan,
    record(name, options = {}) {
      const parent = options.parent ?? null;
      const trace = parent?.traceId ?? traceId();
      const id = spanId();
      const atMs = now();
      if (trace === null || id === null || atMs === null) return;
      const redacted = redactAttributes(options.attributes);
      enqueue({
        traceId: trace,
        spanId: id,
        parentSpanId: parent?.spanId ?? null,
        name: nameOf(name),
        kind: 'internal',
        startMs: atMs,
        endMs: atMs,
        status: 'error',
        attributes: redacted.attributes,
        events: [],
        links: [],
        dropped: { attributes: redacted.dropped, events: 0, links: 0 },
      });
    },
    forward(spans) {
      for (const span of spans) enqueue(span);
    },
    flush,
    stats: () => ({ queued: queue.length, dropped, failedExports }),
  };
}
