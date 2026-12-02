import type {
  Contribution,
  PluginFallback,
  PluginHost,
  SlotName,
  SlotOutcome,
  SlotProps,
} from '@afa/plugins';
import { isValidElement, type ReactNode } from 'react';
import { PluginBoundary } from './plugin-boundary';
import { PluginFallbackView } from './plugin-fallback-view';
import { reportPluginFallback } from './report-plugin-fallback';

/** One rendered contribution of a slot, ready to place: its node is already isolated. */
export interface SlotItem<N extends SlotName> {
  readonly plugin: string;
  readonly contribution: Contribution<N>;
  readonly node: ReactNode;
}

/**
 * The name of the async component a render returned, or null. `render` may be async itself, but
 * it must return markup: React renders a returned component later, outside the host's guard, so
 * an error thrown in it would not be a `PluginFallback`. Only the returned element is checked,
 * not its children.
 */
function asyncComponentOf(node: ReactNode): string | null {
  if (!isValidElement(node)) return null;
  const { type } = node;
  if (typeof type !== 'function') return null;
  return Object.prototype.toString.call(type) === '[object AsyncFunction]'
    ? type.name || 'anonymous'
    : null;
}

/**
 * In development and test, an outcome whose render returned an async component becomes a
 * `render` fallback, reported like any other. Production places what render returned.
 */
function checked<N extends SlotName>(slot: N, outcome: SlotOutcome<N>): SlotOutcome<N> {
  if (process.env.NODE_ENV === 'production' || !outcome.ok) return outcome;
  const name = asyncComponentOf(outcome.node);
  if (name === null) return outcome;
  const fallback: PluginFallback = {
    plugin: outcome.plugin,
    slot,
    stage: 'render',
    message: `render returned the async component <${name}>; await the data in render and return markup`,
  };
  reportPluginFallback(fallback);
  return { plugin: outcome.plugin, contribution: outcome.contribution, ok: false, fallback };
}

/**
 * Renders a slot on the server through the host (in slot order, each `render` guarded) and wraps
 * each node in its own client error boundary. A contribution that threw on the server is a note
 * in development and is left out in production, like a block fallback. In development and test,
 * so is one whose render returned an async component (`checked`). The caller decides the
 * markup around the items (a toolbar, a tab list), so the outlets stay plain components.
 */
export async function slotItems<N extends SlotName>(
  host: PluginHost,
  slot: N,
  props: SlotProps<N>,
  { showFallbacks }: { readonly showFallbacks: boolean },
): Promise<readonly SlotItem<N>[]> {
  const outcomes = (await host.render(slot, props)).map((outcome) => checked(slot, outcome));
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
