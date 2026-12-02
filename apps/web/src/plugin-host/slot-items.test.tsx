import { createPluginHost, definePlugin } from '@afa/plugins';
import type { ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { slotItems } from './slot-items';

const action = (id: string, render: () => ReactNode) =>
  definePlugin({ id, description: id, slots: { 'page.actions': { render } } });

const props = { slug: 'home', title: 'Home', path: '/' };
const html = async (showFallbacks: boolean, ...plugins: Parameters<typeof action>[]) => {
  const host = createPluginHost(plugins.map((args) => action(...args)));
  const items = await slotItems(host, 'page.actions', props, { showFallbacks });
  return items.map((item) => `${item.plugin}=${renderToStaticMarkup(item.node)}`);
};

async function Later() {
  return 'L';
}
const Now = () => 'N';

describe('slotItems', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders each contribution of the slot, in slot order', async () => {
    expect(await html(false, ['share', () => 'S'], ['copy', () => 'C'])).toEqual([
      'copy=C',
      'share=S',
    ]);
  });

  const broken = (): string => {
    throw new Error('boom');
  };

  it('shows a contribution that threw as an accessible note in development', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const [note, share] = await html(true, ['broken', broken], ['share', () => 'S']);
    expect(note).toContain('role="note"');
    expect(note).toContain('aria-label="Plugin broken could not render"');
    expect(note).toContain('page.actions');
    expect(share).toBe('share=S');
  });

  it('leaves it out in production', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    expect(await html(false, ['broken', broken], ['share', () => 'S'])).toEqual(['share=S']);
  });

  describe('a render that returns an async component (development and test)', () => {
    const asyncRender = () => <Later />;

    it('turns it into a render fallback that says what to do instead, and reports it', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      const [note, share] = await html(true, ['late', asyncRender], ['share', () => 'S']);
      expect(note).toContain('aria-label="Plugin late could not render"');
      expect(note).toContain('(render)');
      expect(share).toBe('share=S');
      expect(warn).toHaveBeenCalledExactlyOnceWith(
        '[plugin-fallback]',
        JSON.stringify({
          plugin: 'late',
          slot: 'page.actions',
          stage: 'render',
          message:
            'render returned the async component <Later>; await the data in render and return markup',
        }),
      );
    });

    it('leaves it out when fallbacks are hidden', async () => {
      vi.spyOn(console, 'warn').mockImplementation(() => {});
      expect(await html(false, ['late', asyncRender], ['share', () => 'S'])).toEqual(['share=S']);
    });

    it('accepts a synchronous component and plain markup', async () => {
      expect(await html(true, ['now', () => <Now />], ['tag', () => <b>T</b>])).toEqual([
        'now=N',
        'tag=<b>T</b>',
      ]);
    });

    it('is a development check: production places what render returned', async () => {
      const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
      vi.stubEnv('NODE_ENV', 'production');
      try {
        const host = createPluginHost([action('late', asyncRender)]);
        const items = await slotItems(host, 'page.actions', props, { showFallbacks: false });
        expect(items.map(({ plugin }) => plugin)).toEqual(['late']);
        expect(warn).not.toHaveBeenCalled();
      } finally {
        vi.unstubAllEnvs();
      }
    });
  });
});
