import type { Exporter, SpanRecord } from '@afa/telemetry';

/** Where the browser sends its spans: a Route Handler of this origin. */
export const TELEMETRY_PATH = '/api/telemetry';
/**
 * The largest body one beacon carries. Browsers queue at most 64 KiB of keepalive data (beacons
 * included) per page at a time: half of it leaves room for the rest of the page. The body is
 * ASCII (the allow-list admits nothing else), so its length is its size in bytes.
 */
export const MAX_BEACON_BYTES = 32_768;

/**
 * The browser's exporter: each batch as one JSON body through `send` (`navigator.sendBeacon`),
 * which outlives the page. A body over `maxBytes` is split in halves; a single span over it, or
 * a beacon the browser refuses, throws, and the tracer counts the batch as lost (the halves that
 * left included: the count errs on the side of loss).
 */
export function beaconExporter(
  send: (body: string) => boolean,
  maxBytes = MAX_BEACON_BYTES,
): Exporter {
  const post = (spans: readonly SpanRecord[]): void => {
    const body = JSON.stringify(spans);
    if (body.length > maxBytes) {
      if (spans.length === 1) throw new Error('span larger than a beacon');
      const half = Math.ceil(spans.length / 2);
      // Each half goes on its own: a refused half does not hold back the other.
      const failures = [spans.slice(0, half), spans.slice(half)].flatMap((part) => {
        try {
          post(part);
          return [];
        } catch (error) {
          return [error];
        }
      });
      if (failures.length > 0) throw failures[0];
      return;
    }
    if (!send(body)) throw new Error('beacon refused');
  };
  return post;
}
