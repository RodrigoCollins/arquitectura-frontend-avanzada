import type { ServerRuntime } from '@afa/server-functions';
import { describe, expect, it, vi } from 'vitest';
import { createInMemoryContentSource } from '../content/in-memory-content-source';
import seed from '../content/pages.json';
import { pageEntryTags } from '../page-builder/page-tags';
import type { EditorPrincipal } from '../server-functions/policies';
import { publishBlockFunction } from './publish';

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

const editor: EditorPrincipal = { role: 'editor', via: 'draft-mode' };
const inPreview = (principal: EditorPrincipal | null = editor): ServerRuntime<EditorPrincipal> => ({
  session: { current: async () => principal },
  report: () => {},
  errorId: () => 'err-1',
});

describe('publishBlock', () => {
  it('publishes a block the page already shows and expires only its tag', async () => {
    const invalidate = vi.fn();
    const source = content();
    const publish = publishBlockFunction({ content: source, invalidate });
    await expect(publish.call({ slug: 'home', id: 'hero-1' }, inPreview())).resolves.toEqual({
      ok: true,
      value: ['block:hero-1'],
    });
    expect(invalidate).toHaveBeenCalledExactlyOnceWith('block:hero-1');
    await expect(source.pendingBlocks('home')).resolves.toEqual(['hero-2', 'hero-3']);
  });

  it('publishes a block the page never showed and expires the page too', async () => {
    const invalidate = vi.fn();
    const publish = publishBlockFunction({ content: content(), invalidate });
    await expect(publish.call({ slug: 'home', id: 'hero-3' }, inPreview())).resolves.toEqual({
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
      const expired: (typeof cached)[number][] = [];
      const publish = publishBlockFunction({
        content: source,
        invalidate: (tag) => expired.push(tag),
      });
      await publish.call({ slug: 'home', id }, inPreview());
      expect(
        expired.filter((tag) => cached.includes(tag)),
        `publishing ${id} must expire the published page entry`,
      ).not.toEqual([]);
    }
  });

  it('is for the draft-mode editor: outside preview it is UNAUTHENTICATED and changes nothing', async () => {
    const invalidate = vi.fn();
    const source = content();
    const publish = publishBlockFunction({ content: source, invalidate });
    expect(publish.policy.name).toBe('draft-editor');
    await expect(publish.call({ slug: 'home', id: 'hero-1' }, inPreview(null))).resolves.toEqual({
      ok: false,
      error: { code: 'UNAUTHENTICATED' },
    });
    expect(invalidate).not.toHaveBeenCalled();
    await expect(source.pendingBlocks('home')).resolves.toEqual(['hero-1', 'hero-2', 'hero-3']);
  });

  it('refuses a block the page does not have', async () => {
    const invalidate = vi.fn();
    const publish = publishBlockFunction({ content: content(), invalidate });
    await expect(publish.call({ slug: 'home', id: 'nope' }, inPreview())).resolves.toEqual({
      ok: false,
      error: { code: 'UNKNOWN_BLOCK' },
    });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['no fields', {}],
    ['an id that is not kebab-case', { slug: 'home', id: '../../etc' }],
    ['an id over 64 characters', { slug: 'home', id: 'a'.repeat(65) }],
    ['a slug that is not a string', { slug: ['home'], id: 'hero-1' }],
  ])('answers INVALID_INPUT for %s, before touching the content', async (_, input) => {
    const invalidate = vi.fn();
    const source = content();
    const publishBlock = vi.spyOn(source, 'publishBlock');
    const publish = publishBlockFunction({ content: source, invalidate });
    const result = await publish.call(input, inPreview());
    expect(!result.ok && result.error.code).toBe('INVALID_INPUT');
    expect(publishBlock).not.toHaveBeenCalled();
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('answers INTERNAL with an id, not the message, when the content store fails', async () => {
    const source = content();
    vi.spyOn(source, 'publishBlock').mockRejectedValue(new Error('cms token expired: tok_123'));
    const report = vi.fn();
    const publish = publishBlockFunction({ content: source, invalidate: vi.fn() });
    const result = await publish.call({ slug: 'home', id: 'hero-1' }, { ...inPreview(), report });
    expect(result).toEqual({ ok: false, error: { code: 'INTERNAL', errorId: 'err-1' } });
    expect(JSON.stringify(result)).not.toContain('tok_123');
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ fn: 'publishBlock', stage: 'handler', errorId: 'err-1' }),
    );
  });
});
