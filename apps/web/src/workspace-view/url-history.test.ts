import { describe, expect, it } from 'vitest';
import {
  historyUrlHistory,
  type NavigationLike,
  navigationUrlHistory,
  type UrlHistory,
  urlHistoryOf,
  type WindowLike,
} from './url-history';

/**
 * A browser tab in memory: session history entries, `history.pushState` and `replaceState`, Back,
 * and, with `navigation`, the Navigation API's `currentEntry` and `currententrychange`, fired
 * after every same-document entry change as the HTML standard says (pushState and replaceState
 * included).
 */
function fakeTab({ navigation }: { navigation: boolean }) {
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
            get: () => ({ url: current() }),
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

const adapters = {
  navigationUrlHistory: () => {
    const fake = fakeTab({ navigation: true });
    const { navigation, history } = fake.tab;
    if (navigation === undefined) throw new Error('the fake has a navigation');
    return { fake, urls: navigationUrlHistory(navigation, history) };
  },
  historyUrlHistory: () => {
    const fake = fakeTab({ navigation: false });
    return { fake, urls: historyUrlHistory(fake.tab) };
  },
} satisfies Record<string, () => { fake: ReturnType<typeof fakeTab>; urls: UrlHistory }>;

describe.each(Object.entries(adapters))('%s meets the UrlHistory contract', (_, make) => {
  it('reads the query of the current entry, with its ?', () => {
    expect(make().urls.search()).toBe('?tab=notes');
  });

  it('pushes or replaces an entry with a new query, keeping the path and the fragment', () => {
    const { fake, urls } = make();
    urls.write('?block=grid-1', 'push');
    expect(fake.entries).toEqual([
      'https://shop.example/care?tab=notes#tips',
      'https://shop.example/care?block=grid-1#tips',
    ]);
    urls.write('', 'replace');
    expect(fake.entries[1]).toBe('https://shop.example/care#tips');
    expect(urls.search()).toBe('');
  });

  it('writes nothing for the query the entry already has: no duplicate entry on Back', () => {
    const { fake, urls } = make();
    urls.write('?tab=notes', 'push');
    expect(fake.entries).toHaveLength(1);
  });

  it('tells a listener about its own writes and about Back, until it unsubscribes', () => {
    const { fake, urls } = make();
    const heard: string[] = [];
    const stop = urls.subscribe(() => heard.push(urls.search()));
    urls.write('?block=grid-1', 'push');
    fake.back();
    stop();
    urls.write('?block=hero-1', 'push');
    expect(heard).toEqual(['?block=grid-1', '?tab=notes']);
  });
});

describe('navigationUrlHistory', () => {
  it('hears a pushState written by someone else, as the Next.js router does on a Link', () => {
    const { fake, urls } = adapters.navigationUrlHistory();
    const heard: string[] = [];
    urls.subscribe(() => heard.push(urls.search()));
    fake.tab.history.pushState(null, '', '/care?tab=outline');
    expect(heard).toEqual(['?tab=outline']);
  });
});

describe('historyUrlHistory', () => {
  it('does not hear a pushState written by someone else: the History API has no event for it', () => {
    const { fake, urls } = adapters.historyUrlHistory();
    const heard: string[] = [];
    urls.subscribe(() => heard.push(urls.search()));
    fake.tab.history.pushState(null, '', '/care?tab=outline');
    expect(heard).toEqual([]);
    expect(urls.search()).toBe('?tab=outline');
  });
});

describe('urlHistoryOf', () => {
  it('takes the Navigation API where the browser has it, and the History API where not', () => {
    const modern = fakeTab({ navigation: true }).tab;
    const older = fakeTab({ navigation: false }).tab;
    expect(urlHistoryOf(modern).kind).toBe('navigation');
    expect(urlHistoryOf(older).kind).toBe('history');
  });
});
