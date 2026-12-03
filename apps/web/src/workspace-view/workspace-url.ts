import { choice, createUrlCodec, defineUrlVersion, type StateOf, token } from '@afa/url-state';

/**
 * The view of the workspace a link opens: which sidebar panel, which blocks are selected. The
 * query is a public contract (AGENTS.md, "The URL as a contract"): a released version is never
 * edited, and every link it wrote keeps its meaning.
 */

/** Kebab-case, as block ids (the content source) and plugin ids (`definePlugin`) are. */
export const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
export const MAX_ID_LENGTH = 64;

export const workspaceUrlV1 = defineUrlVersion({
  version: 1,
  fields: {
    tab: choice(['outline', 'notes'], 'outline'),
    block: token({ pattern: ID, maxLength: MAX_ID_LENGTH }),
  },
});

export const workspaceUrl = createUrlCodec(workspaceUrlV1);

export type WorkspaceState = StateOf<typeof workspaceUrlV1>;

/** A query as `location.search` holds it: with its `?`, or the empty string for none. */
export const searchOf = (query: string): string => (query === '' ? '' : `?${query}`);

/** What the components read: no version, no keys. The URL changes, they do not. */
export interface WorkspaceView {
  /** A sidebar panel key; the empty string is the route's first panel. */
  readonly panel: string;
  readonly selected: readonly string[];
}

/** The outline, the default tab, is the first panel of every route with a sidebar. */
export function viewOf(state: WorkspaceState): WorkspaceView {
  return {
    panel: state.tab === 'outline' ? '' : state.tab,
    selected: state.block === '' ? [] : [state.block],
  };
}

const isTab = (key: string): key is WorkspaceState['tab'] => key === 'outline' || key === 'notes';

/** The state with `key` open; the same state when the URL cannot name that panel. */
export function withPanel(state: WorkspaceState, key: string): WorkspaceState {
  return isTab(key) ? { ...state, tab: key } : state;
}

/** One selected block at a time: pressing it again clears it. */
export function withBlockToggled(state: WorkspaceState, id: string): WorkspaceState {
  if (!ID.test(id) || id.length > MAX_ID_LENGTH) return state;
  return { ...state, block: state.block === id ? '' : id };
}
