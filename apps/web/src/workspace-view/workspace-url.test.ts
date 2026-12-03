import { describe, expect, it } from 'vitest';
import { plugins as carePlugins } from '../app/care/plugins';
import { plugins as homePlugins } from '../app/plugins';
import pages from '../content/pages.json';
import { pluginCatalog } from '../plugins/catalog';
import {
  ID,
  MAX_ID_LENGTH,
  MAX_SELECTED,
  viewOf,
  withBlockToggled,
  withPanel,
  workspaceUrl,
} from './workspace-url';

describe('workspace URL', () => {
  it('can name every block of the content and every plugin: their ids are its tokens', () => {
    const ids = [
      ...Object.values(pages.pages).flatMap(({ blocks }) => blocks.map(({ id }) => id)),
      ...pluginCatalog.ids,
    ];
    expect(ids.filter((id) => !ID.test(id) || id.length > MAX_ID_LENGTH)).toEqual([]);
  });

  it('keeps the outline first on every route, as the migration from version 1 assumes', () => {
    for (const host of [homePlugins, carePlugins]) {
      expect(host.contributionsTo('sidebar.panels')[0]?.plugin).toBe('outline');
    }
  });

  it('shows the view a link names, in any version', () => {
    expect(viewOf(workspaceUrl.decode('?tab=notes&block=grid-1').state)).toEqual({
      panel: 'notes',
      selected: ['grid-1'],
    });
    expect(viewOf(workspaceUrl.decode('?v=2&select=quote-1,grid-1').state)).toEqual({
      panel: '',
      selected: ['grid-1', 'quote-1'],
    });
    expect(viewOf(workspaceUrl.defaults)).toEqual({ panel: '', selected: [] });
  });

  it('opens any panel a plugin id names, and writes the first panel as none', () => {
    const state = workspaceUrl.defaults;
    expect(withPanel(state, 'notes', 'outline').panel).toBe('notes');
    expect(withPanel(state, 'remote-reviews', 'outline').panel).toBe('remote-reviews');
    expect(withPanel({ ...state, panel: 'notes' }, 'outline', 'outline').panel).toBe('');
    expect(withPanel(state, 'Not An Id', 'outline')).toBe(state);
  });

  it('selects several blocks in canonical order, and a second press clears one', () => {
    const two = withBlockToggled(withBlockToggled(workspaceUrl.defaults, 'quote-1'), 'grid-1');
    expect(two.select).toEqual(['grid-1', 'quote-1']);
    expect(withBlockToggled(two, 'quote-1').select).toEqual(['grid-1']);
    expect(withBlockToggled(two, 'Not An Id')).toBe(two);
  });

  it('selects at most MAX_SELECTED blocks: the URL has a size it never passes', () => {
    let state = workspaceUrl.defaults;
    for (let index = 0; index <= MAX_SELECTED; index += 1) {
      state = withBlockToggled(state, `block-${index}`);
    }
    expect(state.select).toHaveLength(MAX_SELECTED);
    expect(workspaceUrl.encode(state).length).toBeLessThanOrEqual(workspaceUrl.maxLength);
  });
});
