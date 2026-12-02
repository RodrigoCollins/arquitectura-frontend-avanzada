import { createPluginHost, definePlugin } from '@afa/plugins';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { slotItems } from './slot-items';

const action = (id: string, render: () => string) =>
  definePlugin({ id, description: id, slots: { 'page.actions': { render } } });

const props = { slug: 'home', title: 'Home', path: '/' };
const html = async (showFallbacks: boolean, ...plugins: Parameters<typeof action>[]) => {
  const host = createPluginHost(plugins.map((args) => action(...args)));
  const items = await slotItems(host, 'page.actions', props, { showFallbacks });
  return items.map((item) => `${item.plugin}=${renderToStaticMarkup(item.node)}`);
};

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
});
