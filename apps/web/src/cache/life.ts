import type { CacheLifeProfile } from '@afa/registry';

/** A cache life in seconds, as `cacheLife` takes it. */
export interface Life {
  /** How long the browser's router may reuse the entry without asking the server. */
  readonly stale: number;
  /** After this, the next request is served the entry and a fresh one is made in the background. */
  readonly revalidate: number;
  /** After this with no request, the next one waits for a fresh entry. */
  readonly expire: number;
}

const MINUTE = 60;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/**
 * The preset profiles of Next.js 16.4.6 (`cacheLife` reference, "Preset cache profiles"), the names
 * a block may use. `life.test.ts` holds them to the presets of the installed Next.js.
 */
export const LIFE_PROFILES = {
  seconds: { stale: 30, revalidate: 1, expire: MINUTE },
  minutes: { stale: 5 * MINUTE, revalidate: MINUTE, expire: HOUR },
  hours: { stale: 5 * MINUTE, revalidate: HOUR, expire: DAY },
  days: { stale: 5 * MINUTE, revalidate: DAY, expire: 7 * DAY },
  weeks: { stale: 5 * MINUTE, revalidate: 7 * DAY, expire: 30 * DAY },
  max: { stale: 5 * MINUTE, revalidate: 30 * DAY, expire: 365 * DAY },
} as const satisfies Record<CacheLifeProfile, Life>;

/**
 * Where an entry with this life can be delivered from (`cacheLife` reference, "Prerendering
 * behavior"): `hole` is left out of the prerender and rendered on each request (a revalidate of 0,
 * an expiry under five minutes or a stale time under 30 seconds); `prerender` is in the static
 * HTML but not in the App Shell a link prefetches (a stale time under five minutes); `shell` is in
 * both.
 */
export function placementOf({ stale, revalidate, expire }: Life): 'shell' | 'prerender' | 'hole' {
  if (revalidate === 0 || expire < 5 * MINUTE || stale < 30) return 'hole';
  if (stale < 5 * MINUTE) return 'prerender';
  return 'shell';
}
