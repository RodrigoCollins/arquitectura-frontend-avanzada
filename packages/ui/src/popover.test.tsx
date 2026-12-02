import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { Popover } from './popover';

const render = (node: React.ReactNode) => renderToStaticMarkup(node);
/**
 * React 19.3 writes `popoverTarget` with its capitals; HTML attribute names are case-insensitive,
 * so the browser reads `popovertarget`. The tests read the markup the same way.
 */
const attribute = (html: string, name: string) =>
  [...html.matchAll(new RegExp(` ${name}="([^"]*)"`, 'gi'))].map(([, value]) => value);

describe('Popover', () => {
  const html = render(
    <Popover trigger="Share" title="Share this page">
      <p>Body</p>
    </Popover>,
  );

  it('opens from a button that names the popover in popovertarget: no script toggles it', () => {
    const [panel] = attribute(html, 'id');
    expect(html).toMatch(/^<button type="button" popovertarget="[^"]+">Share<\/button>/i);
    expect(attribute(html, 'popovertarget')[0]).toBe(panel);
  });

  it('is an auto popover: the browser closes it on Escape and on a click outside', () => {
    expect(html).toContain('popover="auto"');
  });

  it('is a non-modal dialog named by its heading', () => {
    const [, title] = attribute(html, 'id');
    expect(html).toContain(`role="dialog" aria-labelledby="${title}"`);
    expect(html).toContain(`<h2 id="${title}">Share this page</h2>`);
  });

  it('takes the heading level of where it sits on the page, h2 by default', () => {
    const at = (headingLevel?: 2 | 3 | 4 | 5 | 6) =>
      render(
        <Popover trigger="A" title="Share" {...(headingLevel ? { headingLevel } : {})}>
          a
        </Popover>,
      ).match(/<(h\d) id="[^"]+">Share<\/\1>/)?.[1];
    expect(at()).toBe('h2');
    expect([3, 4, 5, 6].map((level) => at(level as 3 | 4 | 5 | 6))).toEqual([
      'h3',
      'h4',
      'h5',
      'h6',
    ]);
  });

  it('closes from a button inside it, for touch and for a screen reader', () => {
    expect(html).toMatch(
      /<button type="button" popovertarget="[^"]+" popovertargetaction="hide">Close<\/button>/i,
    );
  });

  it('renders no style and no class of its own: the app styles the parts it names', () => {
    expect(html).not.toMatch(/style=|class=/);
    const styled = render(
      <Popover
        trigger="Share"
        triggerLabel="Share the care guide"
        title="Share"
        closeLabel="Done"
        classNames={{ trigger: 't', panel: 'p', title: 'h', close: 'c' }}
      >
        x
      </Popover>,
    );
    expect(styled).toContain('class="t" aria-label="Share the care guide"');
    expect(styled).toContain('class="p"');
    expect(styled).toContain('class="h"');
    expect(styled).toContain('class="c">Done</button>');
  });

  it('gives each popover on a page its own ids', () => {
    const two = render(
      <>
        <Popover trigger="A" title="A">
          a
        </Popover>
        <Popover trigger="B" title="B">
          b
        </Popover>
      </>,
    );
    const ids = attribute(two, 'id');
    expect(ids).toHaveLength(4);
    expect(new Set(ids).size).toBe(4);
  });
});
