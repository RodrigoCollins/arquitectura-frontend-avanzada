import {
  choice,
  createUrlCodec,
  defineUrlVersion,
  type StateOf,
  token,
  tokenSet,
} from '@afa/url-state';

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

/** At most this many selected blocks: a review points at a few blocks, not at a page. */
export const MAX_SELECTED = 8;

/**
 * Version 2: several selected blocks (`select`), and any panel a plugin contributes (`panel`, a
 * plugin id), not the two tabs version 1 listed: a remote's panel needs no new version.
 */
export const workspaceUrlV2 = defineUrlVersion({
  version: 2,
  fields: {
    panel: token({ pattern: ID, maxLength: MAX_ID_LENGTH }),
    select: tokenSet({ pattern: ID, maxLength: MAX_ID_LENGTH, maxItems: MAX_SELECTED }),
  },
  migrate: {
    from: workspaceUrlV1,
    // The outline, version 1's default, is the first panel of every route with a sidebar
    // (`workspace-url.test.ts`), which is what an empty panel means now.
    up: ({ tab, block }) => ({
      panel: tab === 'outline' ? '' : tab,
      select: block === '' ? [] : [block],
    }),
  },
});

export const workspaceUrl = createUrlCodec(workspaceUrlV2);

export type WorkspaceState = StateOf<typeof workspaceUrlV2>;

/** A query as `location.search` holds it: with its `?`, or the empty string for none. */
export const searchOf = (query: string): string => (query === '' ? '' : `?${query}`);

/** What the components read: no version, no keys. The URL changes, they do not. */
export interface WorkspaceView {
  /** A sidebar panel key; the empty string is the route's first panel. */
  readonly panel: string;
  readonly selected: readonly string[];
}

export function viewOf(state: WorkspaceState): WorkspaceView {
  return { panel: state.panel, selected: state.select };
}

const isId = (value: string) => ID.test(value) && value.length <= MAX_ID_LENGTH;

/**
 * The state with panel `key` open; the same state for a key the URL cannot name. The route's
 * first panel is written as none, so opening it gives the plain path. A panel the route does not
 * have still shows the first one, under another URL: the codec cannot know a route's panels.
 */
export function withPanel(
  state: WorkspaceState,
  key: string,
  first: string | undefined,
): WorkspaceState {
  if (!isId(key)) return state;
  return { ...state, panel: key === first ? '' : key };
}

/** Adds or removes a block; the same state for an id the URL cannot name, or a full selection. */
export function withBlockToggled(state: WorkspaceState, id: string): WorkspaceState {
  if (!isId(id)) return state;
  if (state.select.includes(id))
    return { ...state, select: state.select.filter((item) => item !== id) };
  if (state.select.length >= MAX_SELECTED) return state;
  return { ...state, select: [...state.select, id].sort() };
}
