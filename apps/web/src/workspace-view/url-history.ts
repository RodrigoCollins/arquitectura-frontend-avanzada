/**
 * The address bar as a port: what the workspace view needs from it and nothing else. Two
 * adapters, chosen by what the browser has. Both write through `history.pushState` and
 * `replaceState`, because that is what the Next.js App Router integrates (it patches both, so
 * `useSearchParams` and its own state follow); a `navigation.navigate()` to a new query is a
 * cross-document navigation unless someone intercepts it, and the router does not. They differ
 * in what they hear.
 */
export interface UrlHistory {
  readonly kind: 'navigation' | 'history';
  /** The query of the current entry, with its `?`, or the empty string. */
  search(): string;
  /** A same-document entry with this query (`''` for none), keeping the path and the fragment. */
  write(search: string, mode: 'push' | 'replace'): void;
  /** Calls `listener` after every change of the current entry it can see. Returns the unsubscribe. */
  subscribe(listener: () => void): () => void;
}

/** The parts of `history` it uses. */
export interface HistoryLike {
  pushState(data: null, unused: string, url: string): void;
  replaceState(data: null, unused: string, url: string): void;
}

/** The parts of the Navigation API it uses. */
export interface NavigationLike {
  readonly currentEntry: { readonly url: string | null } | null;
  addEventListener(type: 'currententrychange', listener: () => void): void;
  removeEventListener(type: 'currententrychange', listener: () => void): void;
}

/** The parts of `window` it uses. `navigation` is optional: TypeScript's DOM types say it never is. */
export interface WindowLike {
  readonly location: { readonly href: string };
  readonly history: HistoryLike;
  readonly navigation?: NavigationLike;
  addEventListener(type: 'popstate', listener: () => void): void;
  removeEventListener(type: 'popstate', listener: () => void): void;
}

function writer(history: HistoryLike, href: () => string) {
  return (search: string, mode: 'push' | 'replace'): boolean => {
    const url = new URL(href());
    if (url.search === search) return false;
    url.search = search;
    const path = `${url.pathname}${url.search}${url.hash}`;
    if (mode === 'push') history.pushState(null, '', path);
    else history.replaceState(null, '', path);
    return true;
  };
}

/**
 * The Navigation API: `currententrychange` fires after every same-document change of the current
 * entry, whoever made it (`pushState` and `replaceState` included, the router's too), and after
 * Back and Forward.
 */
export function navigationUrlHistory(
  navigation: NavigationLike,
  history: HistoryLike,
  location: { readonly href: string },
): UrlHistory {
  // `currentEntry` is null in a document whose origin is opaque (a sandboxed preview iframe).
  const href = () => navigation.currentEntry?.url ?? location.href;
  const write = writer(history, href);
  return {
    kind: 'navigation',
    search: () => new URL(href()).search,
    write: (search, mode) => {
      write(search, mode);
    },
    subscribe(listener) {
      navigation.addEventListener('currententrychange', listener);
      return () => navigation.removeEventListener('currententrychange', listener);
    },
  };
}

/**
 * The History API: `popstate` fires on Back and Forward only, never for `pushState` or
 * `replaceState`. So the adapter tells its listeners about its own writes, and a write by anyone
 * else stays unheard until the next traversal.
 */
export function historyUrlHistory(window: WindowLike): UrlHistory {
  const href = () => window.location.href;
  const write = writer(window.history, href);
  const listeners = new Set<() => void>();
  return {
    kind: 'history',
    search: () => new URL(href()).search,
    write(search, mode) {
      if (write(search, mode)) for (const listener of [...listeners]) listener();
    },
    subscribe(listener) {
      listeners.add(listener);
      window.addEventListener('popstate', listener);
      return () => {
        listeners.delete(listener);
        window.removeEventListener('popstate', listener);
      };
    },
  };
}

/**
 * Feature detection, once: the Navigation API is Baseline only since January 2026, and where
 * it has no current entry (an opaque origin) it fires no `currententrychange` either.
 */
export function urlHistoryOf(window: WindowLike): UrlHistory {
  const { navigation } = window;
  return navigation === undefined || navigation.currentEntry === null
    ? historyUrlHistory(window)
    : navigationUrlHistory(navigation, window.history, window.location);
}
