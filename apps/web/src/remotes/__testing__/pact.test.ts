import { describe, expect, it } from 'vitest';
import { pactOf } from './pact';

const reviews = (title: string) => ({
  type: 'reviews-summary',
  version: 1,
  props: { title, average: 4.5, count: 2 },
});
const hero = { type: 'hero', version: 1, props: { title: 'Pans' } };
const names = { consumer: '@afa/web', provider: 'reviews', expose: './blocks-v1' } as const;

/** The namespace as the federated registry routes it, not as a prefix this module guesses. */
const ofReviews = (type: string) => type === 'reviews-summary';

describe('pactOf', () => {
  it('records every stored block of the remote, published and draft, where it is stored', () => {
    const pages = {
      home: {
        blocks: [
          { id: 'hero-1', published: hero, draft: null },
          { id: 'reviews-1', published: reviews('A'), draft: reviews('B') },
        ],
      },
      care: { blocks: [{ id: 'reviews-2', published: null, draft: reviews('C') }] },
    };
    expect(pactOf(pages, names, ofReviews)).toEqual({
      ...names,
      blocks: [
        { at: 'home/reviews-1/published', block: reviews('A') },
        { at: 'home/reviews-1/draft', block: reviews('B') },
        { at: 'care/reviews-2/draft', block: reviews('C') },
      ],
    });
  });

  it('asks the registry which remote owns a type: a look-alike prefix is not the namespace', () => {
    const lookAlike = { type: 'reviews-legacy', version: 1, props: {} };
    const pages = { home: { blocks: [{ id: 'x', published: lookAlike, draft: null }] } };
    expect(pactOf(pages, names, ofReviews).blocks).toEqual([]);
  });
});
