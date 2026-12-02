import { describe, expect, it } from 'vitest';
import { type ContentSeed, createInMemoryContentSource } from './in-memory-content-source';

const hero = (title: string) => ({ type: 'hero', version: 1, props: { title } });
const seed: ContentSeed = {
  pages: {
    home: {
      title: 'Home',
      blocks: [
        { id: 'hero-1', published: hero('Old'), draft: hero('New') },
        { id: 'hero-2', published: hero('Same'), draft: hero('Same') },
        { id: 'hero-3', published: null, draft: hero('Unpublished') },
      ],
    },
  },
};

describe('in-memory content source', () => {
  it('serves the published version of each block, leaving out the never-published ones', async () => {
    const content = createInMemoryContentSource(seed);
    await expect(content.getPage('home', 'published')).resolves.toEqual({
      slug: 'home',
      title: 'Home',
      blocks: [
        { id: 'hero-1', block: hero('Old') },
        { id: 'hero-2', block: hero('Same') },
      ],
    });
  });

  it('serves every draft in draft mode', async () => {
    const page = await createInMemoryContentSource(seed).getPage('home', 'draft');
    expect(page?.blocks.map(({ id }) => id)).toEqual(['hero-1', 'hero-2', 'hero-3']);
    expect(page?.blocks[0]?.block).toEqual(hero('New'));
  });

  it('is null for an unknown page', async () => {
    await expect(createInMemoryContentSource(seed).getPage('nope', 'draft')).resolves.toBeNull();
  });

  it('lists the blocks whose draft is not published', async () => {
    await expect(createInMemoryContentSource(seed).pendingBlocks('home')).resolves.toEqual([
      'hero-1',
      'hero-3',
    ]);
  });

  it('publishes one block: only that block changes', async () => {
    const content = createInMemoryContentSource(seed);
    await expect(content.publishBlock('home', 'hero-1')).resolves.toBe(true);
    const page = await content.getPage('home', 'published');
    expect(page?.blocks).toEqual([
      { id: 'hero-1', block: hero('New') },
      { id: 'hero-2', block: hero('Same') },
    ]);
    await expect(content.pendingBlocks('home')).resolves.toEqual(['hero-3']);
  });

  it('refuses to publish a block it does not have', async () => {
    const content = createInMemoryContentSource(seed);
    await expect(content.publishBlock('home', 'nope')).resolves.toBe(false);
    await expect(content.publishBlock('nope', 'hero-1')).resolves.toBe(false);
  });

  it('owns its data: neither the seed nor a returned page can change it', async () => {
    const seedHero = hero('Same');
    const content = createInMemoryContentSource({
      pages: {
        home: { title: 'Home', blocks: [{ id: 'a', published: seedHero, draft: seedHero }] },
      },
    });
    seedHero.props.title = 'Mutated seed';
    const first = await content.getPage('home', 'published');
    const returned = first === null ? undefined : first.blocks[0];
    if (returned !== undefined) (returned.block as typeof seedHero).props.title = 'Mutated page';
    const again = await content.getPage('home', 'published');
    expect(again?.blocks).toEqual([{ id: 'a', block: hero('Same') }]);
  });

  it.each([
    ['an id that is not kebab-case', 'Hero 1'],
    ['an id longer than 64 characters', 'a'.repeat(65)],
  ])('rejects %s at creation: it becomes a cache tag', (_, id) => {
    const bad: ContentSeed = {
      pages: { home: { title: 'Home', blocks: [{ id, published: null, draft: hero('A') }] } },
    };
    expect(() => createInMemoryContentSource(bad)).toThrowError(/block id/);
  });

  it('rejects a duplicate block id and a page with more blocks than cache tags allow', () => {
    const twice: ContentSeed = {
      pages: {
        home: {
          title: 'Home',
          blocks: [
            { id: 'a', published: null, draft: hero('A') },
            { id: 'a', published: null, draft: hero('B') },
          ],
        },
      },
    };
    expect(() => createInMemoryContentSource(twice)).toThrowError(/duplicate block id "a"/);
    const blocks = Array.from({ length: 128 }, (_, index) => ({
      id: `b-${index}`,
      published: null,
      draft: hero('A'),
    }));
    expect(() =>
      createInMemoryContentSource({ pages: { home: { title: 'Home', blocks } } }),
    ).toThrowError(/127/);
  });
});
