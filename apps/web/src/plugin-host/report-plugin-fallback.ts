import type { PluginFallback } from '@afa/plugins';
import type { Tracer } from '@afa/telemetry';
import { pluginFallbackEvent } from '../telemetry/fallback-events';

/**
 * Reports a contribution that could not render, as `reportFallback` does for a block: one line
 * with the reason. Client-safe (no server import): the error boundary calls it in the browser.
 */
export function reportPluginFallback(fallback: PluginFallback): void {
  console.warn('[plugin-fallback]', JSON.stringify(fallback));
}

/**
 * The reporter of a runtime: the line, and the fallback recorded by that runtime's tracer (the
 * server's for a host's `onFallback`, the browser's for `PluginBoundary`). The message stays in
 * the line: no listed attribute holds it.
 */
export function pluginFallbackReporter(
  tracer: Pick<Tracer, 'record'>,
): (fallback: PluginFallback) => void {
  return (fallback) => {
    reportPluginFallback(fallback);
    const { name, attributes } = pluginFallbackEvent(fallback);
    tracer.record(name, { attributes });
  };
}
