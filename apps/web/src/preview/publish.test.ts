import { describe, expect, it, vi } from 'vitest';
import { createInMemoryContentSource } from '../content/in-memory-content-source';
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
        ],
      },
    },
  });

describe('publishBlockWith', () => {
  it('publishes one block and invalidates only its tag', async () => {
    const invalidate = vi.fn();
    const source = content();
    const publish = publishBlockWith({ content: source, invalidate, isDraft: async () => true });
    await expect(publish('home', 'hero-1')).resolves.toEqual({ ok: true, value: 'block:hero-1' });
    expect(invalidate).toHaveBeenCalledExactlyOnceWith('block:hero-1');
    await expect(source.pendingBlocks('home')).resolves.toEqual(['hero-2']);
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
