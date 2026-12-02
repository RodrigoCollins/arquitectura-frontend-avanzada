import { createPluginHost } from '@afa/plugins';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { outline } from '../outline';
import { notes } from '.';

const props = { slug: 'care', blocks: [] };

describe('notes plugin', () => {
  it('is the Notes tab of the sidebar, after the outline', async () => {
    const outcomes = await createPluginHost([notes, outline]).render('sidebar.panels', props);
    expect(outcomes.map(({ contribution }) => contribution.label)).toEqual(['Outline', 'Notes']);
  });

  it('renders a labelled, empty note for the page', async () => {
    const [outcome] = await createPluginHost([notes]).render('sidebar.panels', props);
    const html = outcome?.ok ? renderToStaticMarkup(outcome.node) : '';
    expect(html).toMatch(/<label for="([^"]+)">Notes on care<\/label><textarea id="\1"/);
    expect(html).toContain('0 characters');
  });
});
