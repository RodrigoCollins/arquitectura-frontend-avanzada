import { describe, expect, it } from 'vitest';
import { slackFindings } from './budget-ratchet';

describe('slackFindings', () => {
  it('finds nothing while every budget is at most maxRoom above what it measures', () => {
    expect(slackFindings({ '/': 24_529 }, { '/': 28_672 }, 6_144)).toEqual([]);
  });

  it('asks for a lower budget when the code shrank: room nobody chose is room to grow into', () => {
    expect(slackFindings({ '/cart': 13_468 }, { '/cart': 20_480 }, 6_144)).toEqual([
      '/cart ships 13468 B under a budget of 20480 B: 7012 B of room, over the 6144 B a budget may leave. Lower it to 17408 B (what it ships plus 3072 B, in whole KiB)',
    ]);
  });

  it('leaves alone a route it did not measure, one with no budget, and one at exactly maxRoom', () => {
    expect(slackFindings({ '/a': 1_000, '/c': 500 }, { '/a': 7_144, '/b': 99_999 }, 6_144)).toEqual(
      [],
    );
  });
});
