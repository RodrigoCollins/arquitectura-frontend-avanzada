import type { FallbackBlock } from '@afa/registry';

/**
 * Reports a fallback: the registry's `onFallback`, and the renderer's own when a loader throws.
 * It logs the reason only, never `raw`, which may carry personal data (see "Planned" in
 * AGENTS.md). Chapter 15 turns this line into a span on the page's trace.
 */
export function reportFallback(fallback: FallbackBlock): void {
  console.warn('[block-fallback]', JSON.stringify(fallback.reason));
}
