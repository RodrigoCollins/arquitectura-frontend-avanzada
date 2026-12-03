import type { NavigationLike, WindowLike } from '../url-history';

/**
 * A browser tab in memory: session history entries, `history.pushState` and `replaceState`, Back,
 * and, with `navigation`, the Navigation API's `currentEntry` and `currententrychange`, fired
 * after every same-document entry change as the HTML standard says (pushState and replaceState
 * included).
 */
export function fakeTab({
  navigation,
  currentEntry = true,
}: {
  navigation: boolean;
  /** `false`: `navigation.currentEntry` is null, as in a sandboxed or opaque-origin document. */
  currentEntry?: boolean;
}) {
  const entries = ['https://shop.example/care?tab=notes#tips'];
  let index = 0;
  const current = () => entries[index] as string;
  const win = new EventTarget();
  const nav = new EventTarget();
  const changed = () => nav.dispatchEvent(new Event('currententrychange'));
  const commit = (url: string, push: boolean) => {
    const next = new URL(url, current()).href;
    if (push) {
      entries.splice(index + 1);
      entries.push(next);
      index += 1;
    } else {
      entries[index] = next;
    }
    changed();
  };
  const tab: WindowLike = Object.assign(win, {
    location: {
      get href() {
        return current();
      },
    },
    history: {
      pushState: (_: null, __: string, url: string) => commit(url, true),
      replaceState: (_: null, __: string, url: string) => commit(url, false),
    },
    ...(navigation
      ? {
          // A getter, defined (Object.assign would copy the value it reads once).
          navigation: Object.defineProperty(nav, 'currentEntry', {
            get: () => (currentEntry ? { url: current() } : null),
          }) as EventTarget & NavigationLike,
        }
      : {}),
  });
  return {
    tab,
    entries,
    back() {
      index -= 1;
      changed();
      win.dispatchEvent(new Event('popstate'));
    },
  };
}
