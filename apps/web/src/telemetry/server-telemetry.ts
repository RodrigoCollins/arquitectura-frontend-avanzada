import 'server-only';
import { type Clock, createTracer, type SpanRecord } from '@afa/telemetry';
import { SERVER_SAMPLE_RATE, sampleRateOf, serverExporter } from './exporters';
import { randomIds } from './random-ids';

/**
 * The composition root of the server's telemetry: one tracer per process. Every new trace is
 * recorded in development; in production `AFA_TRACE_SAMPLE_RATE` (default 0.1) decides, and a
 * trace that started in a browser keeps the browser's decision. Errors and fallbacks are kept
 * whatever the rate (`record`).
 */
const log = (line: string) => console.info(line);

const serverClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = setTimeout(run, ms);
    // A flush that waits never keeps a process (a build, a test) alive. Optional: a runtime
    // whose timers are numbers (the edge) has no `unref`, and a throw here would stop the flushes.
    (timer as { unref?: () => void }).unref?.();
    return () => clearTimeout(timer);
  },
};
const ids = randomIds((bytes) => crypto.getRandomValues(bytes));

export const serverTracer = createTracer({
  exporter: serverExporter(process.env, fetch, log, 'afa-web'),
  clock: serverClock,
  ids,
  sampleRate: sampleRateOf(
    process.env['AFA_TRACE_SAMPLE_RATE'],
    process.env.NODE_ENV === 'production' ? SERVER_SAMPLE_RATE : 1,
  ),
});

/**
 * The relay of the browsers' spans: their own queue and exporter, under `service.name`
 * `afa-browser`, so a backend never takes a visitor's claim for the server's. It records nothing
 * itself (rate 0); `forward` bounds what a flood of beacons can push to the collector.
 */
const browserRelay = createTracer({
  exporter: serverExporter(process.env, fetch, log, 'afa-browser'),
  clock: serverClock,
  ids,
  sampleRate: 0,
});

/** Spans a browser sent, already read through `spansFrom`: queued for the collector. */
export function exportBrowserSpans(spans: readonly SpanRecord[]): void {
  browserRelay.forward(spans);
}
