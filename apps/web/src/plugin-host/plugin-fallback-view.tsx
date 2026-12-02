import type { PluginFallback } from '@afa/plugins';

/** What a contribution that could not render shows in development: which plugin, where, why. */
export function PluginFallbackView({ fallback }: { fallback: Omit<PluginFallback, 'message'> }) {
  return (
    <aside
      className="plugin-fallback"
      role="note"
      aria-label={`Plugin ${fallback.plugin} could not render`}
    >
      ~plugin {fallback.plugin} in {fallback.slot} ({fallback.stage}). Only visible in development.
    </aside>
  );
}
