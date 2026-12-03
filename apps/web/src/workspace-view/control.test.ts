import { describe, expect, it } from 'vitest';
import { fakeTab } from './__testing__/fake-tab';
import { canonicalize, controlOf } from './control';
import { historyUrlHistory } from './url-history';
import { MAX_SELECTED, workspaceUrl } from './workspace-url';

/** The address bar of a tab at `search`, through the History API adapter. */
function tabAt(search: string) {
  const fake = fakeTab({ navigation: false });
  fake.tab.history.replaceState(null, '', `/care${search}`);
  return { fake, urls: historyUrlHistory(fake.tab) };
}

describe('canonicalize', () => {
  it('replaces an old, reordered or partly invalid link with what it means now, in place', () => {
    const { fake, urls } = tabAt('?block=grid-1&tab=notes&utm_source=mail');
    canonicalize(urls);
    expect(fake.entries).toEqual(['https://shop.example/care?v=2&panel=notes&select=grid-1']);
  });

  it('writes nothing for a canonical link, nor for none', () => {
    for (const search of ['?v=2&select=grid-1', '']) {
      const { fake, urls } = tabAt(search);
      const before = [...fake.entries];
      canonicalize(urls);
      expect(fake.entries).toEqual(before);
    }
  });
});

describe('controlOf', () => {
  it('selects a block as a new entry: Back undoes it', () => {
    const { fake, urls } = tabAt('');
    controlOf(workspaceUrl.defaults, urls).toggleBlock('grid-1');
    expect(fake.entries).toEqual([
      'https://shop.example/care',
      'https://shop.example/care?v=2&select=grid-1',
    ]);
  });

  it('opens a panel in place, and writes the first panel of the route as none', () => {
    const { fake, urls } = tabAt('?v=2&panel=notes');
    const state = workspaceUrl.decode(urls.search()).state;
    expect(controlOf(state, urls).showPanel('outline', 'outline')).toBe(true);
    expect(fake.entries).toEqual(['https://shop.example/care']);
  });

  it('answers false for a panel the URL cannot name, and writes nothing', () => {
    const { fake, urls } = tabAt('');
    expect(controlOf(workspaceUrl.defaults, urls).showPanel('Not An Id', 'outline')).toBe(false);
    expect(fake.entries).toEqual(['https://shop.example/care']);
  });

  it('says when the selection is full, so a block cannot be added in silence', () => {
    const { urls } = tabAt('');
    const ids = Array.from({ length: MAX_SELECTED }, (_, index) => `block-${index}`);
    expect(controlOf(workspaceUrl.defaults, urls).full).toBe(false);
    expect(controlOf({ panel: '', select: ids }, urls).full).toBe(true);
  });
});
