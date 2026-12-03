import 'server-only';
import type { FallbackBlock } from '@afa/registry';
import { blockFallbackEvent, remoteFallbackEvent } from '../telemetry/fallback-events';
import { serverTracer } from '../telemetry/server-telemetry';

/**
 * Reports a fallback: the registry's `onFallback`, and the renderer's own when a loader throws.
 * It logs the reason only, never `raw`, which may carry personal data (see "Planned" in
 * AGENTS.md), and records the fallback in the server's trace, whatever the sampling, with the
 * listed attributes of `blockFallbackEvent` only.
 */
export function reportFallback(fallback: FallbackBlock): void {
  console.warn('[block-fallback]', JSON.stringify(fallback.reason));
  const { name, attributes } = blockFallbackEvent(fallback);
  serverTracer.record(name, { attributes });
}

/** Reports a remote the page builder runs without: its name, and `kindOf` of what failed. */
export function reportRemoteUnavailable(remote: string, detail: string): void {
  console.warn('[remote-unavailable]', remote, detail);
  const { name, attributes } = remoteFallbackEvent(remote, detail);
  serverTracer.record(name, { attributes });
}
