import { describe, expect, it } from 'vitest';
import { pactOf } from './pact';

const reviews = (title: string) => ({
  type: 'reviews-summary',
  version: 1,
  props: { title, average: 4.5, count: 2 },
});
const hero = { type: 'hero', version: 1, props: { title: 'Pans' } };

describe('pactOf', () => {
  it('records every stored block of the remote namespace, published and draft, where it is stored', () => {
    const pages = {
      home: {
        blocks: [
          { id: 'hero-1', published: hero, draft: null },
          { id: 'reviews-1', published: reviews('A'), draft: reviews('B') },
        ],
      },
      care: { blocks: [{ id: 'reviews-2', published: null, draft: reviews('C') }] },
    };
    expect(
      pactOf(pages, { consumer: '@afa/web', provider: 'reviews', expose: './blocks-v1' }),
    ).toEqual({
      consumer: '@afa/web',
      provider: 'reviews',
      expose: './blocks-v1',
      blocks: [
        { at: 'home/reviews-1/published', block: reviews('A') },
        { at: 'home/reviews-1/draft', block: reviews('B') },
        { at: 'care/reviews-2/draft', block: reviews('C') },
      ],
    });
  });

  it('owns a namespace by its prefix, not by a look-alike type', () => {
    const lookAlike = { type: 'reviewsish', version: 1, props: {} };
    const pages = { home: { blocks: [{ id: 'x', published: lookAlike, draft: null }] } };
    expect(
      pactOf(pages, { consumer: '@afa/web', provider: 'reviews', expose: './blocks-v1' }).blocks,
    ).toEqual([]);
  });
});
