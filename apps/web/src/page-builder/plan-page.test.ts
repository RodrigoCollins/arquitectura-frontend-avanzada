import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import { describe, expect, it } from 'vitest';
import { planPage } from './plan-page';

const fallback: FallbackBlock = {
  type: FALLBACK_TYPE,
  reason: { kind: 'unknown-type', type: 'carousel' },
  raw: {},
};
const hero = { type: 'hero' as const, version: 1 as const, props: { title: 'A' } };
const stored = [
  { id: 'hero-1', block: { stored: 'hero' } },
  { id: 'promo-1', block: { stored: 'promo' } },
];

describe('planPage', () => {
  it('pairs each resolved block with the id and the input it was stored under, in page order', () => {
    expect(planPage(stored, [hero, fallback], { showFallbacks: true })).toEqual([
      { id: 'hero-1', block: hero, raw: { stored: 'hero' } },
      { id: 'promo-1', block: fallback, raw: { stored: 'promo' } },
    ]);
  });

  it('leaves fallbacks out in production', () => {
    expect(planPage(stored, [hero, fallback], { showFallbacks: false })).toEqual([
      { id: 'hero-1', block: hero, raw: { stored: 'hero' } },
    ]);
  });
});
