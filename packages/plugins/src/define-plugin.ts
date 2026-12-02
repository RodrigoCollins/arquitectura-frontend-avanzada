import type { Rendered, SlotName, SlotProps, Slots } from './slots';

/** The fields a slot asks of each contribution beyond `render` (a panel's `label`). */
type FieldsOf<N extends SlotName> = Omit<Slots[N], 'props'>;

/**
 * What one plugin adds to one slot. `render` receives exactly the props the slot declares and may
 * be async: on a React host it is a Server Component body, and only what it renders from a
 * `'use client'` module reaches the browser.
 */
export type Contribution<N extends SlotName> = FieldsOf<N> & {
  /** Lower renders first; equal orders follow the plugin id. Default 0. */
  readonly order?: number;
  /** Whether to render for these props (an action only in preview). Default: always. */
  readonly when?: (props: SlotProps<N>) => boolean;
  readonly render: (props: SlotProps<N>) => Rendered | Promise<Rendered>;
};

/** At most one contribution per declared slot. An undeclared slot key is a type error. */
export type Contributions = { readonly [N in SlotName]?: Contribution<N> };

export interface PluginConfig<I extends string> {
  /** Kebab-case, unique in a host: it names the plugin's directory and its fallbacks. */
  readonly id: I;
  /** What the plugin is for, for the people who enable it. */
  readonly description: string;
  readonly slots: Contributions;
}

export interface Plugin<I extends string = string> {
  readonly id: I;
  readonly description: string;
  readonly slots: Contributions;
}

export class PluginDefinitionError extends Error {
  override readonly name = 'PluginDefinitionError';
  constructor(
    readonly code:
      | 'INVALID_ID'
      | 'MISSING_DESCRIPTION'
      | 'NO_CONTRIBUTION'
      | 'INVALID_CONTRIBUTION'
      | 'DUPLICATE_ID',
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}

const PLUGIN_ID = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
export const MAX_PLUGIN_ID_LENGTH = 64;

function checkContribution(id: string, slot: string, contribution: unknown): void {
  const fail = (what: string) => {
    throw new PluginDefinitionError(
      'INVALID_CONTRIBUTION',
      `plugin "${id}" contributes to "${slot}" ${what}.`,
    );
  };
  if (typeof contribution !== 'object' || contribution === null) fail('nothing');
  const { render, when, order } = contribution as Record<string, unknown>;
  if (typeof render !== 'function') fail('without a render function');
  if (when !== undefined && typeof when !== 'function') fail('with a when that is not a function');
  if (order !== undefined && !Number.isFinite(order)) fail(`with the order ${String(order)}`);
}

/**
 * Defines a plugin. Throws a `PluginDefinitionError` at definition time (module load), never at
 * render time: a broken plugin fails the build, not a page. The slots and their props are checked
 * by the compiler against the host's `Slots`; this checks what a type cannot (the id's shape, a
 * render that is not a function, a missing description or slots, when the config comes from
 * JavaScript).
 */
export function definePlugin<const I extends string>(config: PluginConfig<I>): Plugin<I> {
  if (!PLUGIN_ID.test(config.id) || config.id.length > MAX_PLUGIN_ID_LENGTH) {
    throw new PluginDefinitionError(
      'INVALID_ID',
      `"${config.id}" is not a kebab-case plugin id of at most ${MAX_PLUGIN_ID_LENGTH} characters (e.g. "edit-in-cms").`,
    );
  }
  // A JavaScript config may omit what the type requires: each such case is a named error too.
  if (typeof config.description !== 'string' || config.description.trim() === '') {
    throw new PluginDefinitionError(
      'MISSING_DESCRIPTION',
      `plugin "${config.id}" has no description.`,
    );
  }
  const slots =
    typeof config.slots === 'object' && config.slots !== null ? Object.entries(config.slots) : [];
  if (slots.length === 0) {
    throw new PluginDefinitionError(
      'NO_CONTRIBUTION',
      `plugin "${config.id}" contributes to no slot.`,
    );
  }
  for (const [slot, contribution] of slots) checkContribution(config.id, slot, contribution);
  return Object.freeze({
    id: config.id,
    description: config.description,
    slots: Object.freeze({ ...config.slots }),
  });
}
