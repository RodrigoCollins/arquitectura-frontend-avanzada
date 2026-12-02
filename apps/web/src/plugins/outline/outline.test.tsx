import { createPluginHost } from '@afa/plugins';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { outline } from '.';

const panel = async (blocks: readonly { id: string; type: string }[]) => {
  const [outcome] = await createPluginHost([outline]).render('sidebar.panels', {
    slug: 'home',
    blocks,
  });
  return {
    label: outcome?.contribution.label,
    html: outcome?.ok ? renderToStaticMarkup(outcome.node) : '',
  };
};

describe('outline plugin', () => {
  it('is the Outline tab of the sidebar', async () => {
    expect((await panel([])).label).toBe('Outline');
  });

  it('lists the blocks of the page in page order, each with its type and id', async () => {
    const { html } = await panel([
      { id: 'hero-1', type: 'hero' },
      { id: 'promo-1', type: '~fallback' },
    ]);
    expect(html).toBe(
      '<ol class="outline"><li><code>hero</code> block:hero-1</li><li><code>~fallback</code> block:promo-1</li></ol>',
    );
  });

  it('says so when the page has no block', async () => {
    expect((await panel([])).html).toBe('<p class="outline">This page has no blocks.</p>');
  });
});
