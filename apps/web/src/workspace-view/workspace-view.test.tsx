import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PanelTabs } from '../plugin-host/panel-tabs';
import { BlockSelect } from './block-select';
import { WorkspaceViewProvider } from './workspace-view';

const panels = [
  { key: 'outline', label: 'Outline', content: <p>blocks</p> },
  { key: 'notes', label: 'Notes', content: <p>draft</p> },
];

describe('the workspace view on the server', () => {
  it('renders the defaults: the static HTML cannot know the query, the browser reads it', () => {
    const html = renderToStaticMarkup(
      <WorkspaceViewProvider>
        <BlockSelect id="grid-1" />
        <PanelTabs label="Page tools" panels={panels} />
      </WorkspaceViewProvider>,
    );
    expect(html).toContain(
      '<button type="button" class="block__select" aria-pressed="false" aria-label="Select block grid-1">select</button>',
    );
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*>Outline<\/button>/);
  });

  it('renders no select button outside a workspace: a block alone has no view to change', () => {
    expect(renderToStaticMarkup(<BlockSelect id="grid-1" />)).toBe('');
  });
});
