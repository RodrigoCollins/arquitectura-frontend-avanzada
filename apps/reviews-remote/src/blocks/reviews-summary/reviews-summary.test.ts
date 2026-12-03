import { createRegistry } from '@afa/registry';
import { describe, expect, it } from 'vitest';
import { reviewsSummary } from './index';

const registry = createRegistry([reviewsSummary]);
const resolve = (props: unknown) =>
  registry.resolveBlock({ type: 'reviews-summary', version: 1, props });

const valid = {
  title: 'What cooks say',
  average: 4.6,
  count: 128,
  highlights: [{ quote: 'Boils in four minutes.', author: 'Lin' }],
};

describe('reviews-summary', () => {
  it('resolves an average, a count and up to three highlights', async () => {
    expect(await resolve(valid)).toEqual({
      ok: true,
      value: { type: 'reviews-summary', version: 1, props: valid },
      migratedFrom: null,
    });
  });

  it('defaults to no highlights', async () => {
    const { highlights: _, ...rest } = valid;
    const result = await resolve(rest);
    expect(result.ok && result.value.props).toEqual({ ...rest, highlights: [] });
  });

  it.each([
    ['an average under 1', { ...valid, average: 0.5 }, ['average']],
    ['an average over 5', { ...valid, average: 5.1 }, ['average']],
    ['an average with two decimals', { ...valid, average: 4.25 }, ['average']],
    ['no reviews to average', { ...valid, count: 0 }, ['count']],
    ['a count that is not whole', { ...valid, count: 1.5 }, ['count']],
    [
      'four highlights',
      { ...valid, highlights: Array(4).fill(valid.highlights[0]) },
      ['highlights'],
    ],
    [
      'an empty quote',
      { ...valid, highlights: [{ quote: '', author: 'Lin' }] },
      ['highlights', 0, 'quote'],
    ],
  ])('falls back on %s', async (_, props, path) => {
    const result = await resolve(props);
    expect(result.ok ? null : result.error.reason).toMatchObject({
      kind: 'invalid-props',
      issues: [expect.objectContaining({ path })],
    });
  });
});
