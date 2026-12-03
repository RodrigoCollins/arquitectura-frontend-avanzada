'use client';

import { createContext, type ReactNode, useEffect, useState, useSyncExternalStore } from 'react';
import { canonicalize, controlOf, type WorkspaceControl } from './control';
import { type UrlHistory, urlHistoryOf } from './url-history';
import { workspaceUrl } from './workspace-url';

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

  // After the effects of this commit, not during them: the Next.js router patches
  // `history.replaceState` in an effect of its own, and a parent's effects run after its
  // children's. A replace before the patch would leave the router's state off the entry.
  useEffect(() => {
    let live = true;
    queueMicrotask(() => {
      // Once per query the provider rendered; a newer one has its own turn.
      if (live && urls.search() === search) canonicalize(urls);
    });
    return () => {
      live = false;
    };
  }, [urls, search]);

  const control = controlOf(workspaceUrl.decode(search).state, urls);
  return <WorkspaceViewContext value={control}>{children}</WorkspaceViewContext>;
}
