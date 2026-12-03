'use client';

import { createContext, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { type UrlHistory, urlHistoryOf } from './url-history';
import {
  searchOf,
  viewOf,
  type WorkspaceState,
  type WorkspaceView,
  withBlockToggled,
  withPanel,
  workspaceUrl,
} from './workspace-url';

/** The view and the two changes the workspace makes to it. */
export interface WorkspaceControl extends WorkspaceView {
  /**
   * Opens a panel through the URL; `first` is the route's first panel, written as none. `false`
   * when the URL cannot name the panel: the caller keeps it.
   */
  showPanel(key: string, first: string | undefined): boolean;
  /** Selects or clears a block, as a new history entry: Back undoes a selection. */
  toggleBlock(id: string): void;
}

export const WorkspaceViewContext = createContext<WorkspaceControl | null>(null);

/** There is no address bar on the server: the defaults, which is what the static HTML shows. */
const serverHistory: UrlHistory = {
  kind: 'history',
  search: () => '',
  write: () => {},
  subscribe: () => () => {},
};

/**
 * The browser's composition root of the workspace URL: it reads the address bar through the
 * `UrlHistory` adapter the browser supports, decodes it with the codec, puts the canonical query
 * back in the address bar, and gives the components the view. Its children stay Server
 * Components, and the pages stay static: no `searchParams`, no `useSearchParams`.
 */
export function WorkspaceViewProvider({ children }: { children: ReactNode }) {
  const [urls] = useState(() =>
    typeof window === 'undefined' ? serverHistory : urlHistoryOf(window),
  );
  // The server snapshot is the empty query, so hydration matches the static HTML, and React
  // renders again at once with the address bar's.
  const search = useSyncExternalStore(urls.subscribe, urls.search, () => '');
  const { state, canonical } = workspaceUrl.decode(search);

  // A link people shared may be old, reordered or partly invalid: the address bar shows what it
  // means now, in place, with no new entry.
  useEffect(() => {
    if (searchOf(canonical) !== search) urls.write(searchOf(canonical), 'replace');
  }, [urls, search, canonical]);

  const write = (next: WorkspaceState, mode: 'push' | 'replace') =>
    urls.write(searchOf(workspaceUrl.encode(next)), mode);
  const control: WorkspaceControl = {
    ...viewOf(state),
    showPanel(key, first) {
      const next = withPanel(state, key, first);
      if (next === state) return false;
      write(next, 'replace');
      return true;
    },
    toggleBlock: (id) => write(withBlockToggled(state, id), 'push'),
  };
  return <WorkspaceViewContext value={control}>{children}</WorkspaceViewContext>;
}
