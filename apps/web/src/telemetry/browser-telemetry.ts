import { type Clock, createTracer, type Tracer } from '@afa/telemetry';
import { beaconExporter, TELEMETRY_PATH } from './beacon';
import { randomIds } from './random-ids';

/**
 * The share of the browser's traces recorded: one visit in ten. The server keeps the browser's
 * decision for the rest of the trace, so this one number sets the cost of the whole pipeline.
 * Errors and fallbacks are recorded whatever it says.
 */
export const BROWSER_SAMPLE_RATE = 0.1;

/** Time in the browser: `Date.now` and `setTimeout`. */
export const browserClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = window.setTimeout(run, ms);
    return () => window.clearTimeout(timer);
  },
};

let tracer: Tracer | undefined;

/**
 * The browser's tracer: one per page, made on first use (after hydration, never on the server),
 * like the cart's engine. Spans leave in beacons to `/api/telemetry`, every few seconds and when
 * the page goes to the background, which may be the last moment it runs.
 */
export function browserTracer(): Tracer {
  if (tracer !== undefined) return tracer;
  const made = createTracer({
    exporter: beaconExporter((body) => navigator.sendBeacon(TELEMETRY_PATH, body)),
    clock: browserClock,
    ids: randomIds((bytes) => crypto.getRandomValues(bytes)),
    sampleRate: BROWSER_SAMPLE_RATE,
    limits: { maxQueue: 128 },
  });
  // Absent where there is no page (a test renders without a DOM): spans then leave on the timer.
  globalThis.document?.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') void made.flush();
  });
  tracer = made;
  return made;
}
