import type { Contribution, PluginHost, SlotName, SlotProps } from '@afa/plugins';
import type { ReactNode } from 'react';
import { PluginBoundary } from './plugin-boundary';
import { PluginFallbackView } from './plugin-fallback-view';

/** One rendered contribution of a slot, ready to place: its node is already isolated. */
export interface SlotItem<N extends SlotName> {
  readonly plugin: string;
  readonly contribution: Contribution<N>;
  readonly node: ReactNode;
}

/**
 * Renders a slot on the server through the host (in slot order, each `render` guarded) and wraps
 * each node in its own client error boundary. A contribution that threw on the server is a note
 * in development and is left out in production, like a block fallback. The caller decides the
 * markup around the items (a toolbar, a tab list), so the outlets stay plain components.
 */
export async function slotItems<N extends SlotName>(
  host: PluginHost,
  slot: N,
  props: SlotProps<N>,
  { showFallbacks }: { readonly showFallbacks: boolean },
): Promise<readonly SlotItem<N>[]> {
  const outcomes = await host.render(slot, props);
  return outcomes.flatMap((outcome): SlotItem<N>[] => {
    const { plugin, contribution } = outcome;
    if (!outcome.ok) {
      return showFallbacks
        ? [
            {
              plugin,
              contribution,
              node: <PluginFallbackView key={plugin} fallback={outcome.fallback} />,
            },
          ]
        : [];
    }
    const node = (
      <PluginBoundary key={plugin} plugin={plugin} slot={slot} showFallback={showFallbacks}>
        {outcome.node}
      </PluginBoundary>
    );
    return [{ plugin, contribution, node }];
  });
}
