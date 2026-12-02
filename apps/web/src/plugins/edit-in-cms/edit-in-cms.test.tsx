import { createPluginHost } from '@afa/plugins';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { editInCms } from '.';

const host = createPluginHost([editInCms]);
const toolbar = { slug: 'home', id: 'hero-1', type: 'hero' };

describe('edit-in-cms plugin', () => {
  it('adds nothing to a block toolbar out of preview', async () => {
    expect(await host.render('block.toolbar', { ...toolbar, preview: false })).toEqual([]);
  });

  it('links each block to its entry in the CMS in preview', async () => {
    const [outcome] = await host.render('block.toolbar', { ...toolbar, preview: true });
    expect(outcome?.ok && renderToStaticMarkup(outcome.node)).toBe(
      '<a class="toolbar-link" href="https://cms.example.com/pages/home/blocks/hero-1" aria-label="Edit block hero-1 in the CMS">Edit in CMS</a>',
    );
  });

  it('escapes the slug and the id in the link', async () => {
    const [outcome] = await host.render('block.toolbar', {
      ...toolbar,
      slug: 'a b',
      id: 'x/y',
      preview: true,
    });
    expect(outcome?.ok && renderToStaticMarkup(outcome.node)).toContain(
      '/pages/a%20b/blocks/x%2Fy"',
    );
  });
});
