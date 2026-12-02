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
  it('adds a share button to the page actions, named after the page, that opens a popover', async () => {
    const html = await render();
    expect(html).toMatch(
      /^<button type="button" popovertarget="[^"]+" class="share__trigger" aria-label="Share Caring for cast iron">Share<\/button>/i,
    );
    expect(html).toMatch(
      /<div id="[^"]+" popover="auto" role="dialog" aria-labelledby="[^"]+" class="popover">/,
    );
  });

  it('shows the path and the two actions in the popover', async () => {
    const html = await render();
    expect(html).toContain('<h2 id=');
    expect(html).toContain('>Share this page</h2>');
    expect(html).toContain('<p class="share__path"><code>/care</code></p>');
    expect(html).toContain('<button type="button">Copy link</button>');
    expect(html).toContain('<button type="button">Share…</button>');
  });

  it('announces what happened in a live region, empty until an action runs', async () => {
    expect(await render()).toContain('<output aria-live="polite"></output>');
  });
});
