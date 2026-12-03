import { createPluginHost, definePlugin } from '@afa/plugins';
import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportPluginFallback } from '../plugin-host/report-plugin-fallback';
import { BlockSlot } from './block-slot';
import { loadBlockData } from './load-block';
import { reportFallback } from './report-fallback';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('next/navigation', () => ({ unstable_rethrow: vi.fn() }));
vi.mock('./load-block', { spy: true });
vi.mock('./report-fallback', { spy: true });
// The remote's view renders in its own cached Server Component; here, a stub that says what it got.
vi.mock('../remotes/remote-block', () => ({
  RemoteBlockView: ({ remote, type, props }: { remote: string; type: string; props: unknown }) => (
    <output>
      {remote}/{type} {JSON.stringify(props)}
    </output>
  ),
}));

type SlotProps = Parameters<typeof BlockSlot>[0];
type Defaulted = 'raw' | 'slug' | 'preview' | 'plugins';
/** The stored input defaults to the block itself, and the page to one without plugins. */
const render = async ({ raw, ...element }: Omit<SlotProps, Defaulted> & Partial<SlotProps>) =>
  renderToStaticMarkup(
    await BlockSlot({
      slug: 'home',
      preview: false,
      plugins: createPluginHost([]),
      ...element,
      raw: raw ?? element.block,
    }),
  );

/** A toolbar button that names the block it is on, and one that always throws. */
const toolbarPlugins = createPluginHost(
  [
    definePlugin({
      id: 'pin',
      description: 'Pins a block.',
      slots: {
        'block.toolbar': {
          render: ({ id, type }) => (
            <button type="button">
              Pin {type} {id}
            </button>
          ),
        },
      },
    }),
    definePlugin({
      id: 'broken',
      description: 'Throws.',
      slots: {
        'block.toolbar': {
          render: () => {
            throw new Error('boom');
          },
        },
      },
    }),
  ],
  { onFallback: reportPluginFallback },
);

const unknownType: FallbackBlock = {
  type: FALLBACK_TYPE,
  reason: { kind: 'unknown-type', type: 'carousel' },
  raw: { type: 'carousel', version: 1, props: {} },
};

describe('BlockSlot', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders a block without a loader from its props, loading nothing', async () => {
    const html = await render({
      id: 'hero-1',
      block: { type: 'hero', version: 1, props: { title: 'Sale' } },
      showFallbacks: true,
    });
    expect(html).toContain('Sale');
    expect(loadBlockData).not.toHaveBeenCalled();
  });

  it('frames a rendered block in its labelled section, tagged with its type and id', async () => {
    const html = await render({
      id: 'hero-1',
      block: { type: 'hero', version: 1, props: { title: 'Sale' } },
      showFallbacks: false,
    });
    expect(html).toMatch(/^<section class="block" aria-label="Block hero-1">/);
    expect(html).toContain(
      '<span class="block__tag" aria-hidden="true">hero@1 · block:hero-1</span>',
    );
  });

  it('renders a block with a loader from its props and its loaded data', async () => {
    const html = await render({
      id: 'grid-1',
      block: { type: 'product-grid', version: 1, props: { columns: 2, productIds: ['MUG-2'] } },
      showFallbacks: true,
    });
    expect(loadBlockData).toHaveBeenCalledOnce();
    expect(html).toContain('data-columns="2"');
    expect(html).toContain('aria-label="Add');
  });

  it('frames a remote block like a local one, and renders it through the remote’s view', async () => {
    const html = await render({
      id: 'reviews-1',
      block: { remote: 'reviews', type: 'reviews-summary', version: 1, props: { average: 4.6 } },
      showFallbacks: false,
    });
    expect(html).toMatch(/^<section class="block" aria-label="Block reviews-1">/);
    expect(html).toContain('reviews-summary@1 · block:reviews-1');
    expect(html).toContain('<output>reviews/reviews-summary {&quot;average&quot;:4.6}</output>');
    expect(loadBlockData).not.toHaveBeenCalled();
  });

  it('shows a fallback as an accessible note in development', async () => {
    const html = await render({ id: 'promo-1', block: unknownType, showFallbacks: true });
    expect(html).toMatch(/^<section class="block" aria-label="Block promo-1">/);
    expect(html).toContain('~fallback · block:promo-1');
    expect(html).toContain('role="note"');
    expect(html).toContain('promo-1');
    expect(html).toContain('unknown-type');
  });

  it('renders nothing for a fallback in production', async () => {
    expect(await render({ id: 'promo-1', block: unknownType, showFallbacks: false })).toBe('');
  });

  it('turns a loader that throws into a reported fallback, never a broken page', async () => {
    vi.mocked(loadBlockData).mockRejectedValueOnce(new Error('catalog down'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = await render({
      id: 'grid-1',
      block: { type: 'product-grid', version: 1, props: { columns: 3, productIds: ['MUG-2'] } },
      showFallbacks: true,
    });
    expect(html).toContain('role="note"');
    expect(html).toContain('~fallback · block:grid-1');
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[block-fallback]',
      JSON.stringify({
        kind: 'threw',
        type: 'product-grid',
        version: 1,
        stage: 'load',
        message: 'catalog down',
      }),
    );
  });

  it('renders nothing in production when a loader throws: no section, no tag, no note', async () => {
    vi.mocked(loadBlockData).mockRejectedValueOnce(new Error('catalog down'));
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = await render({
      id: 'grid-1',
      block: { type: 'product-grid', version: 1, props: { columns: 3, productIds: ['MUG-2'] } },
      showFallbacks: false,
    });
    expect(html).toBe('');
  });

  it('keeps the stored input as the raw of a load fallback, and reports only the reason', async () => {
    vi.mocked(loadBlockData).mockRejectedValueOnce(new Error('catalog down'));
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // As stored: `columns` omitted. The resolved block carries its default.
    const stored = { type: 'product-grid', version: 1, props: { productIds: ['MUG-2'] } };
    await render({
      id: 'grid-1',
      block: { type: 'product-grid', version: 1, props: { columns: 3, productIds: ['MUG-2'] } },
      raw: stored,
      showFallbacks: false,
    });
    expect(vi.mocked(reportFallback).mock.calls[0]?.[0].raw).toBe(stored);
    expect(JSON.stringify(warn.mock.calls)).not.toContain('MUG-2');
  });

  it('renders the toolbar contributions of the block after its tag', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = await render({
      id: 'hero-1',
      block: { type: 'hero', version: 1, props: { title: 'Sale' } },
      showFallbacks: false,
      plugins: toolbarPlugins,
    });
    expect(html).toContain(
      'block:hero-1</span><div class="block__toolbar" role="toolbar" aria-label="Block hero-1 tools"><button type="button">Pin hero hero-1</button></div>',
    );
  });

  it('keeps the block when a toolbar contribution throws, and reports it', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = await render({
      id: 'hero-1',
      block: { type: 'hero', version: 1, props: { title: 'Sale' } },
      showFallbacks: false,
      plugins: toolbarPlugins,
    });
    expect(html).toContain('Sale');
    expect(warn).toHaveBeenCalledWith(
      '[plugin-fallback]',
      JSON.stringify({ plugin: 'broken', slot: 'block.toolbar', stage: 'render', message: 'boom' }),
    );
  });

  it('offers the toolbar on a fallback in development, with its type', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const html = await render({
      id: 'promo-1',
      block: unknownType,
      showFallbacks: true,
      plugins: toolbarPlugins,
    });
    expect(html).toContain('Pin ~fallback promo-1');
  });

  it('renders no toolbar when no plugin contributes to it', async () => {
    const html = await render({
      id: 'hero-1',
      block: { type: 'hero', version: 1, props: { title: 'Sale' } },
      showFallbacks: false,
    });
    expect(html).not.toContain('role="toolbar"');
  });
});
