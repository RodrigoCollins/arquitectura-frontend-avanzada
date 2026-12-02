import { createPluginHost } from '@afa/plugins';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { share } from '.';

const render = async () => {
  const [outcome] = await createPluginHost([share]).render('page.actions', {
    slug: 'care',
    title: 'Caring for cast iron',
    path: '/care',
  });
  return outcome?.ok ? renderToStaticMarkup(outcome.node) : '';
};

describe('share plugin', () => {
  it('adds a share button to the page actions, named after the page', async () => {
    const html = await render();
    expect(html).toContain(
      '<button type="button" aria-label="Share Caring for cast iron">Share</button>',
    );
  });

  it('announces what happened in a live region, empty until the button is used', async () => {
    expect(await render()).toContain('<output aria-live="polite"></output>');
  });
});
