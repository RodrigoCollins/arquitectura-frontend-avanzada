import { type Contribution, type Plugin, PluginDefinitionError } from './define-plugin';
import type { Rendered, SlotName, SlotProps } from './slots';

/** Why a contribution did not render. Logged and counted like a block fallback. */
export interface PluginFallback {
  readonly plugin: string;
  readonly slot: string;
  /**
   * `when`: its predicate threw; `render`: its render threw or rejected; `client`: its client part
   * threw in the browser (set by the host's error boundary, never by the core).
   */
  readonly stage: 'when' | 'render' | 'client';
  readonly message: string;
}

/** One contribution of a slot, with the plugin it comes from. */
export interface SlotEntry<N extends SlotName> {
  readonly plugin: string;
  readonly contribution: Contribution<N>;
}

/** What `render` gives for one contribution: its node, or the fallback that replaces it. */
export type SlotOutcome<N extends SlotName> = SlotEntry<N> &
  (
    | { readonly ok: true; readonly node: Rendered }
    | { readonly ok: false; readonly fallback: PluginFallback }
  );

export interface PluginHostOptions {
  /** Called once per fallback, with the reason only. It must not throw (if it does, it is ignored). */
  readonly onFallback?: (fallback: PluginFallback) => void;
}

export interface PluginHost<I extends string = string> {
  /** The enabled plugins' ids, in the order given. Frozen. */
  readonly ids: readonly I[];
  has(id: string): boolean;
  /** The contributions to a slot: by `order`, then by plugin id. */
  contributionsTo<N extends SlotName>(slot: N): readonly SlotEntry<N>[];
  /**
   * Renders every contribution to a slot whose `when` holds for these props, in slot order, all
   * at once. Never rejects: a `when` or a `render` that throws is a fallback in its place, so one
   * plugin cannot break the page.
   */
  render<N extends SlotName>(slot: N, props: SlotProps<N>): Promise<readonly SlotOutcome<N>[]>;
}

function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return 'unprintable thrown value';
  }
}

/**
 * UTF-16 code unit order (`<` on strings), not `localeCompare`: the same on every machine and in
 * every locale. For the ASCII ids the id pattern allows it equals code-point order.
 */
type Sortable = { readonly plugin: string; readonly contribution: { readonly order?: number } };
const byOrderThenId = (a: Sortable, b: Sortable) =>
  (a.contribution.order ?? 0) - (b.contribution.order ?? 0) ||
  (a.plugin < b.plugin ? -1 : a.plugin > b.plugin ? 1 : 0);

/**
 * The plugins one page enables. Throws `DUPLICATE_ID` at module load. Which plugins a page enables
 * is decided by what its module imports, so a plugin that is not imported here is not in that
 * page's bundle (see `bundle.contract.test.ts` in the web app).
 */
export function createPluginHost<const P extends readonly Plugin[]>(
  plugins: P,
  options: PluginHostOptions = {},
): PluginHost<P[number]['id']> {
  const ids = Object.freeze(plugins.map(({ id }) => id));
  const duplicate = ids.find((id, index) => ids.indexOf(id) !== index);
  if (duplicate !== undefined) {
    throw new PluginDefinitionError('DUPLICATE_ID', `two plugins have the id "${duplicate}".`);
  }

  const contributionsTo = <N extends SlotName>(slot: N): readonly SlotEntry<N>[] =>
    plugins
      .flatMap(({ id, slots }): SlotEntry<N>[] => {
        const contribution: Contribution<N> | undefined = slots[slot];
        return contribution === undefined ? [] : [{ plugin: id, contribution }];
      })
      .sort(byOrderThenId);

  const report = (fallback: PluginFallback) => {
    try {
      options.onFallback?.(fallback);
    } catch {
      // A broken reporter must not break the page it reports on.
    }
  };

  const renderOne = async <N extends SlotName>(
    slot: N,
    entry: SlotEntry<N>,
    props: SlotProps<N>,
  ): Promise<SlotOutcome<N> | null> => {
    let stage: PluginFallback['stage'] = 'when';
    try {
      if (entry.contribution.when !== undefined && !entry.contribution.when(props)) return null;
      stage = 'render';
      return { ...entry, ok: true, node: await entry.contribution.render(props) };
    } catch (error) {
      const fallback = { plugin: entry.plugin, slot, stage, message: messageOf(error) };
      report(fallback);
      return { ...entry, ok: false, fallback };
    }
  };

  return Object.freeze({
    ids,
    has: (id: string) => ids.includes(id),
    contributionsTo,
    async render<N extends SlotName>(slot: N, props: SlotProps<N>) {
      const outcomes = await Promise.all(
        contributionsTo(slot).map((entry) => renderOne(slot, entry, props)),
      );
      return outcomes.filter((outcome) => outcome !== null);
    },
  });
}
