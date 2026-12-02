import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { PanelTabs } from './panel-tabs';

const html = renderToStaticMarkup(
  <PanelTabs
    label="Page tools"
    panels={[
      { key: 'outline', label: 'Outline', content: <p>blocks</p> },
      { key: 'notes', label: 'Notes', content: <p>draft</p> },
    ]}
  />,
);

describe('PanelTabs', () => {
  it('names its tab list and selects the first tab', () => {
    expect(html).toContain('role="tablist" aria-label="Page tools"');
    expect(html.match(/aria-selected="true"/g)).toHaveLength(1);
    expect(html).toMatch(/<button[^>]*aria-selected="true"[^>]*>Outline<\/button>/);
  });

  it('renders the visible panel on the server', () => {
    expect(html).toContain('<p>blocks</p>');
  });

  it('keeps a hidden panel out of the server HTML: React renders a hidden Activity in the browser', () => {
    expect(html).not.toContain('<p>draft</p>');
    expect(html).toMatch(/<div[^>]*role="tabpanel"[^>]*hidden=""[^>]*><\/div>/);
  });

  it('points each tab at its panel and each panel back at its tab', () => {
    const tabs = [...html.matchAll(/id="([^"]+)"[^>]*aria-controls="([^"]+)"/g)];
    expect(tabs).toHaveLength(2);
    for (const [, tab, panel] of tabs) {
      expect(html).toContain(`id="${panel}" aria-labelledby="${tab}"`);
    }
  });
});
