import { describe, expect, it, vi } from 'vitest';
import { createInMemoryContentSource } from '../content/in-memory-content-source';
import seed from '../content/pages.json';
import { pageEntryTags } from '../page-builder/page-tags';
import { publishBlockWith } from './publish';

const hero = (title: string) => ({ type: 'hero', version: 1, props: { title } });
const content = () =>
  createInMemoryContentSource({
    pages: {
      home: {
        title: 'Home',
        blocks: [
          { id: 'hero-1', published: hero('Old'), draft: hero('New') },
          { id: 'hero-2', published: hero('Kept'), draft: hero('Kept, edited') },
          { id: 'hero-3', published: null, draft: hero('Brand new') },
        ],
      },
    },
  });

describe('publishBlockWith', () => {
  it('publishes a block the page already shows and expires only its tag', async () => {
    const invalidate = vi.fn();
    const source = content();
    const publish = publishBlockWith({ content: source, invalidate, isDraft: async () => true });
    await expect(publish('home', 'hero-1')).resolves.toEqual({ ok: true, value: ['block:hero-1'] });
    expect(invalidate).toHaveBeenCalledExactlyOnceWith('block:hero-1');
    await expect(source.pendingBlocks('home')).resolves.toEqual(['hero-2', 'hero-3']);
  });

  it('publishes a block the page never showed and expires the page too', async () => {
    const invalidate = vi.fn();
    const publish = publishBlockWith({ content: content(), invalidate, isDraft: async () => true });
    await expect(publish('home', 'hero-3')).resolves.toEqual({
      ok: true,
      value: ['block:hero-3', 'page:home'],
    });
    expect(invalidate.mock.calls).toEqual([['block:hero-3'], ['page:home']]);
  });

  it('expires the cached published page for every pending block of the seed', async () => {
    const source = createInMemoryContentSource(seed);
    const pending = await source.pendingBlocks('home');
    expect(pending).toContain('grid-2');
    for (const id of pending) {
      const cached = pageEntryTags('home', await source.getPage('home', 'published'));
      const expired: string[] = [];
      const publish = publishBlockWith({
        content: source,
        invalidate: (tag) => expired.push(tag),
        isDraft: async () => true,
      });
      await publish('home', id);
      expect(
        expired.filter((tag) => cached.includes(tag)),
        `publishing ${id} must expire the published page entry`,
      ).not.toEqual([]);
    }
  });

  it('refuses outside draft mode, invalidating nothing', async () => {
    const invalidate = vi.fn();
    const publish = publishBlockWith({
      content: content(),
      invalidate,
      isDraft: async () => false,
    });
    await expect(publish('home', 'hero-1')).resolves.toEqual({
      ok: false,
      error: 'not-in-preview',
    });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('refuses a block the page does not have', async () => {
    const invalidate = vi.fn();
    const publish = publishBlockWith({ content: content(), invalidate, isDraft: async () => true });
    await expect(publish('home', 'nope')).resolves.toEqual({ ok: false, error: 'unknown-block' });
    expect(invalidate).not.toHaveBeenCalled();
  });
});
