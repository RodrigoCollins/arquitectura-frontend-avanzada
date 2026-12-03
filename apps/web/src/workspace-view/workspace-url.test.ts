import { describe, expect, it } from 'vitest';
import pages from '../content/pages.json';
import { pluginCatalog } from '../plugins/catalog';
import {
  ID,
  MAX_ID_LENGTH,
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

  it('shows the view a link names', () => {
    expect(viewOf(workspaceUrl.decode('?tab=notes&block=grid-1').state)).toEqual({
      panel: 'notes',
      selected: ['grid-1'],
    });
    expect(viewOf(workspaceUrl.defaults)).toEqual({ panel: '', selected: [] });
  });

  it('opens a panel the URL can name, and leaves the state as it was for one it cannot', () => {
    const state = workspaceUrl.defaults;
    expect(withPanel(state, 'notes')).toEqual({ ...state, tab: 'notes' });
    expect(withPanel(state, 'share')).toBe(state);
  });

  it('selects one block at a time, and a second press clears it', () => {
    const one = withBlockToggled(workspaceUrl.defaults, 'grid-1');
    expect(viewOf(one).selected).toEqual(['grid-1']);
    expect(viewOf(withBlockToggled(one, 'hero-1')).selected).toEqual(['hero-1']);
    expect(viewOf(withBlockToggled(one, 'grid-1')).selected).toEqual([]);
    expect(withBlockToggled(one, 'Not An Id')).toBe(one);
  });
});
