import type { PluginFallback } from '@afa/plugins';
import type { FallbackBlock } from '@afa/registry';
import { type Attributes, redactAttributes } from '@afa/telemetry';

/** What a fallback leaves in the trace: a name and the listed attributes, nothing else. */
export type FallbackEvent = { readonly name: string; readonly attributes: Attributes };

/**
 * The attributes of a fallback, read through the allow-list: a block type or a remote name that
 * came from stored content and is not an identifier is left out, never sent as text. The free
 * text a fallback carries (a message, the issues, the raw input) has no attribute to go to.
 */
const listed = (raw: Record<string, unknown>): Attributes => redactAttributes(raw).attributes;

export function blockFallbackEvent({ reason }: FallbackBlock): FallbackEvent {
  return {
    name: 'fallback.block',
    attributes: listed({
      'afa.block.reason': reason.kind,
      'afa.block.type': 'type' in reason ? reason.type : undefined,
      'afa.stage': reason.kind === 'threw' ? reason.stage : undefined,
      'afa.remote': reason.kind === 'remote-unavailable' ? reason.remote : undefined,
      'error.type': reason.kind === 'remote-unavailable' ? reason.detail : undefined,
    }),
  };
}

export function pluginFallbackEvent({ plugin, stage }: PluginFallback): FallbackEvent {
  return {
    name: 'fallback.plugin',
    attributes: listed({ 'afa.plugin': plugin, 'afa.stage': stage }),
  };
}

/** A remote the page builder runs without; `detail` is `kindOf` of what failed. */
export function remoteFallbackEvent(remote: string, detail: string): FallbackEvent {
  return {
    name: 'fallback.remote',
    attributes: listed({ 'afa.remote': remote, 'error.type': detail }),
  };
}
