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
const exporter = serverExporter(process.env, fetch, (line) => console.info(line));

const serverClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    // `unref`: a flush that waits never keeps a process (a build, a test) alive.
    const timer = setTimeout(run, ms).unref();
    return () => clearTimeout(timer);
  },
};

export const serverTracer = createTracer({
  exporter,
  clock: serverClock,
  ids: randomIds((bytes) => crypto.getRandomValues(bytes)),
  sampleRate: sampleRateOf(
    process.env['AFA_TRACE_SAMPLE_RATE'],
    process.env.NODE_ENV === 'production' ? SERVER_SAMPLE_RATE : 1,
  ),
});

/** Spans a browser sent, already read through `spansFrom`: to the same exporter. Never rejects. */
export async function exportBrowserSpans(spans: readonly SpanRecord[]): Promise<void> {
  try {
    if (spans.length > 0) await exporter(spans);
  } catch {
    // The collector is down: the browser's spans are lost, the browser's page is not.
  }
}
