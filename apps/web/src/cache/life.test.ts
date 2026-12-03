import { defaultConfig } from 'next/dist/server/config-shared';
import { describe, expect, it } from 'vitest';
import nextConfig from '../../next.config';
import { LIFE_PROFILES, placementOf } from './life';

describe('LIFE_PROFILES', () => {
  it('are the profiles this app runs: an upgrade, or a next.config.ts, that changes one fails here', () => {
    const cacheLife = { ...defaultConfig.cacheLife, ...nextConfig.cacheLife };
    for (const name of Object.keys(LIFE_PROFILES) as (keyof typeof LIFE_PROFILES)[]) {
      expect(cacheLife[name], name).toEqual(LIFE_PROFILES[name]);
    }
  });
});

describe('placementOf', () => {
  it.each([
    ['a life of minutes or more', { stale: 300, revalidate: 60, expire: 3600 }, 'shell'],
    ['a stale time under five minutes', { stale: 60, revalidate: 60, expire: 3600 }, 'prerender'],
    ['a stale time under 30 seconds', { stale: 29, revalidate: 60, expire: 3600 }, 'hole'],
    ['an expiry under five minutes', { stale: 300, revalidate: 1, expire: 299 }, 'hole'],
    ['a revalidate of 0', { stale: 300, revalidate: 0, expire: 3600 }, 'hole'],
  ] as const)('places %s: %j', (_, life, placement) => {
    expect(placementOf(life)).toBe(placement);
  });

  it('keeps every preset in the App Shell but seconds', () => {
    expect(Object.entries(LIFE_PROFILES).map(([name, life]) => [name, placementOf(life)])).toEqual([
      ['seconds', 'hole'],
      ['minutes', 'shell'],
      ['hours', 'shell'],
      ['days', 'shell'],
      ['weeks', 'shell'],
      ['max', 'shell'],
    ]);
  });
});
