import { CACHE_SCOPES } from './scopes';
import { TAG_FAMILIES, type TagFamily, type TagFamilyRule } from './tags';

/**
 * Every mutation that expires cache entries: the families it may expire, how, and the one module
 * that calls `expire` for it. `now` is `updateTag`: the next read waits for fresh data (a Server
 * Action only, read-your-own-writes). `in-background` is `revalidateTag(tag, 'max')`: the next
 * read gets the stale entry while a fresh one is made (anywhere on the server, a webhook).
 */
export interface Invalidation {
  readonly file: string;
  readonly expires: readonly TagFamily[];
  readonly how: 'now' | 'in-background';
}

export const INVALIDATIONS = {
  publishBlock: {
    file: 'apps/web/src/server-functions/index.ts',
    expires: ['block', 'page'],
    how: 'now',
  },
  catalogChanged: {
    file: 'apps/web/src/app/api/catalog-changed/route.ts',
    expires: ['product'],
    how: 'in-background',
  },
} as const satisfies Record<string, Invalidation>;

export type MutationName = keyof typeof INVALIDATIONS;
export type ExpiresOf<M extends MutationName> = (typeof INVALIDATIONS)[M]['expires'][number];

/** The tables the graph is made of; the tests pass smaller ones. */
export interface CacheContract {
  readonly families: Readonly<Record<string, TagFamilyRule>>;
  readonly scopes: Readonly<Record<string, { readonly families: readonly string[] }>>;
  readonly invalidations: Readonly<Record<string, { readonly expires: readonly string[] }>>;
}

export const CACHE_CONTRACT: CacheContract = {
  families: TAG_FAMILIES,
  scopes: CACHE_SCOPES,
  invalidations: INVALIDATIONS,
};

const keysWhere = <T>(record: Readonly<Record<string, T>>, test: (value: T) => boolean) =>
  Object.entries(record)
    .filter(([, value]) => test(value))
    .map(([key]) => key);

/**
 * What is wrong with the graph from tags to the scopes that carry them and the mutations that
 * expire them: a carried family no mutation expires (stale data with no way out but time), a
 * mutation that expires a family no scope carries (an invalidation that does nothing), a family
 * nothing carries, and a reason not to expire a family that a mutation now expires.
 */
export function invalidationGaps({ families, scopes, invalidations }: CacheContract): string[] {
  const gaps: string[] = [];
  for (const [name, { expires }] of Object.entries(invalidations)) {
    for (const family of expires) {
      if (keysWhere(scopes, (scope) => scope.families.includes(family)).length === 0) {
        gaps.push(
          `mutation "${name}" expires family "${family}", which no cache scope carries: it expires nothing`,
        );
      }
    }
  }
  for (const [family, rule] of Object.entries(families)) {
    const carriers = keysWhere(scopes, (scope) => scope.families.includes(family));
    const expirers = keysWhere(invalidations, (mutation) => mutation.expires.includes(family));
    if (carriers.length === 0) {
      gaps.push(
        `family "${family}" is carried by no cache scope: tag the scope that holds its data, or remove the family`,
      );
    } else if (expirers.length === 0 && rule.unexpiredBecause === undefined) {
      gaps.push(
        `family "${family}" is carried by ${carriers.join(', ')} and expired by no mutation: declare the mutation in INVALIDATIONS, or write why in unexpiredBecause`,
      );
    }
    if (expirers.length > 0 && rule.unexpiredBecause !== undefined) {
      gaps.push(
        `family "${family}" is expired by ${expirers.join(', ')} and still says why it is not: remove unexpiredBecause`,
      );
    }
  }
  return gaps;
}

/** The cache scopes whose entries a mutation can expire: those that carry a family it expires. */
export function scopesExpiredBy(contract: CacheContract, mutation: string): string[] {
  const expires = contract.invalidations[mutation]?.expires ?? [];
  return keysWhere(contract.scopes, (scope) =>
    scope.families.some((family) => expires.includes(family)),
  );
}
