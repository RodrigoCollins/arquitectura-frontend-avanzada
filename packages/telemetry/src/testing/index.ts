/** Test support of the telemetry core: an exporter that keeps what it receives, a clock the test moves and ids it can predict. */
import {
  type Clock,
  createTracer,
  type Exporter,
  type Ids,
  type SpanRecord,
  type Tracer,
} from '../tracer';

export type MemoryExporter = {
  readonly exporter: Exporter;
  /** Every span exported so far, in order. */
  spans(): readonly SpanRecord[];
  clear(): void;
};

/** An exporter that keeps every batch in memory: the deterministic sink of the contract tests. */
export function memoryExporter(): MemoryExporter {
  let kept: SpanRecord[] = [];
  return {
    exporter: (spans) => {
      kept = [...kept, ...spans];
    },
    spans: () => kept,
    clear: () => {
      kept = [];
    },
  };
}

export type ManualClock = Clock & {
  /** Moves the time and runs, in order, every callback due by then. */
  advance(ms: number): void;
};

/** A clock that moves only when the test says so. */
export function manualClock(start = 1_000_000): ManualClock {
  let now = start;
  let timers: { readonly at: number; readonly run: () => void; readonly id: number }[] = [];
  let nextId = 0;
  return {
    now: () => now,
    after(ms, run) {
      const id = nextId++;
      timers.push({ at: now + ms, run, id });
      return () => {
        timers = timers.filter((timer) => timer.id !== id);
      };
    },
    advance(ms) {
      const until = now + ms;
      for (;;) {
        const due = timers
          .filter(({ at }) => at <= until)
          .sort((a, b) => a.at - b.at || a.id - b.id)[0];
        if (due === undefined) break;
        timers = timers.filter((timer) => timer !== due);
        now = due.at;
        due.run();
      }
      now = until;
    },
  };
}

/** Ids a test can predict: 1, 2, 3... as lowercase hex of the right length. */
export function sequentialIds(): Ids {
  let next = 1;
  const hex = (length: number) => (next++).toString(16).padStart(length, '0');
  return { traceId: () => hex(32), spanId: () => hex(16) };
}

/** A tracer that records nothing: for a test about something else that needs one. */
export function silentTracer(): Tracer {
  return createTracer({
    exporter: () => {},
    clock: manualClock(),
    ids: sequentialIds(),
    sampleRate: 0,
  });
}
