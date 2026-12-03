import type { Ids } from '@afa/telemetry';

const hex = (bytes: Uint8Array) =>
  Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');

/**
 * Trace and span ids from a source of random bytes: `crypto.getRandomValues` in the browser and
 * on the server. The tracer rejects an all-zero id, so the host never has to.
 */
export function randomIds(fill: (bytes: Uint8Array) => Uint8Array): Ids {
  return {
    traceId: () => hex(fill(new Uint8Array(16))),
    spanId: () => hex(fill(new Uint8Array(8))),
  };
}
