import { type Exporter, toOtlp } from '@afa/telemetry';

/** The OpenTelemetry scope every span of the app is reported under. */
const SCOPE = '@afa/telemetry';
const SERVICE = 'afa-web';
/** A collector that does not answer within this long loses the batch. */
const EXPORT_TIMEOUT_MS = 5_000;

/** One line per span, for development and for a log pipeline that reads stdout. */
export function consoleExporter(log: (line: string) => void): Exporter {
  return (spans) => {
    for (const { traceId, spanId, name, status, startMs, endMs, attributes } of spans) {
      log(
        `[trace] ${traceId} ${spanId} ${name} ${status} ${endMs - startMs}ms ${JSON.stringify(attributes)}`,
      );
    }
  };
}

/**
 * OTLP/HTTP with a JSON body, to any OpenTelemetry collector. A refusal or a timeout rejects: the
 * tracer counts the lost batch and the request that made the spans never waits for it.
 */
export function otlpHttpExporter(url: string, fetch: typeof globalThis.fetch): Exporter {
  return async (spans) => {
    const response = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify(toOtlp(spans, { service: SERVICE, scope: SCOPE })),
      signal: AbortSignal.timeout(EXPORT_TIMEOUT_MS),
    });
    if (!response.ok) throw new Error(`collector answered ${response.status}`);
  };
}

/** The server's exporter: OTLP to `AFA_OTLP_TRACES_URL` when it is an http(s) URL, else the log. */
export function serverExporter(
  env: Readonly<Record<string, string | undefined>>,
  fetch: typeof globalThis.fetch,
  log: (line: string) => void,
): Exporter {
  const url = env['AFA_OTLP_TRACES_URL'];
  return url !== undefined && /^https?:\/\//.test(url)
    ? otlpHttpExporter(url, fetch)
    : consoleExporter(log);
}

/**
 * The server's share of new traces in production. At least the browser's: a trace the browser
 * sampled is sampled by the same function of its id here, so a lower rate would cut it.
 */
export const SERVER_SAMPLE_RATE = 0.1;

/** A sample rate from the environment: a number in [0, 1], or the fallback. */
export function sampleRateOf(raw: string | undefined, fallback: number): number {
  if (raw === undefined || raw.trim() === '') return fallback;
  const rate = Number(raw);
  return Number.isFinite(rate) && rate >= 0 && rate <= 1 ? rate : fallback;
}
