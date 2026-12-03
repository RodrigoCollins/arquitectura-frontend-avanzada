import type { BlockExamples } from '@afa/registry/testing';
import fc from 'fast-check';

/** Test support: valid and invalid props of every block the remote exposes, for blockContract. */
const text = (maxLength: number) => fc.string({ minLength: 1, maxLength });

export const EXAMPLES: Readonly<Record<string, BlockExamples>> = {
  'reviews-summary': {
    valid: {
      1: fc.record(
        {
          title: text(80),
          average: fc.integer({ min: 10, max: 50 }).map((tenths) => tenths / 10),
          count: fc.integer({ min: 1, max: 1_000_000 }),
          highlights: fc.array(fc.record({ quote: text(240), author: text(80) }), { maxLength: 3 }),
        },
        { requiredKeys: ['title', 'average', 'count'] },
      ),
    },
    invalid: [
      {},
      { title: 'Reviews', average: 6, count: 3 },
      { title: 'Reviews', average: 4, count: 0 },
    ],
  },
};
