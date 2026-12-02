import type { PluginFallback } from '@afa/plugins';

/**
 * Reports a contribution that could not render, as `reportFallback` does for a block: one line
 * with the reason. Client-safe (no server import): the error boundary calls it in the browser.
 */
export function reportPluginFallback(fallback: PluginFallback): void {
  console.warn('[plugin-fallback]', JSON.stringify(fallback));
}
