import 'server-only';
import { cacheTag, revalidateTag, updateTag } from 'next/cache';
import {
  type ExpiresOf,
  INVALIDATIONS,
  type Invalidation,
  type MutationName,
} from './invalidations';
import type { FamiliesOf, ScopeName } from './scopes';
import type { TagOf } from './tags';

/**
 * The one module that hands cache tags to Next.js (`cache.contract.test.ts` holds every other
 * module to it). A scope tags its entry with the families `CACHE_SCOPES` declares for it, and a
 * mutation expires the families `INVALIDATIONS` declares for it: anything else is a type error.
 * `cacheLife` stays at each scope, where Next.js asks for it.
 */
export function tagScope<S extends ScopeName>(
  // Names the scope for the types and for the contract, which holds the call to its module.
  _scope: S,
  ...tags: readonly TagOf<FamiliesOf<S>>[]
): void {
  cacheTag(...tags);
}

/**
 * Expires one tag, the way the mutation's row says: `now` (`updateTag`, the next read waits; it
 * throws outside a Server Action) or `in-background` (`revalidateTag` with the `max` profile, the
 * next read gets the stale entry while a fresh one is made).
 */
export function expire<M extends MutationName>(mutation: M, tag: TagOf<ExpiresOf<M>>): void {
  // Read through the row's declared type: a new kind of invalidation is a type error below.
  const row: Invalidation = INVALIDATIONS[mutation];
  const how = row.how;
  switch (how) {
    case 'now':
      updateTag(tag);
      return;
    case 'in-background':
      revalidateTag(tag, 'max');
      return;
    default: {
      const unknown: never = how;
      throw new Error(`Unknown invalidation ${String(unknown)}`);
    }
  }
}
