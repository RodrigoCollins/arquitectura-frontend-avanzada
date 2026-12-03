import type { TagFamily } from './tags';

/**
 * Every cache scope of the app: each function whose body starts with `'use cache'`. Next.js keys
 * an entry by the build, the function and its serialized arguments (`use cache` reference, "Cache
 * keys"), so the parameters are the key, and an entry is shared by every visitor whose request
 * computes the same arguments. `cache.contract.test.ts` finds the directives in the code and holds
 * them to this table.
 */
export interface CacheScope {
  /** The module, from the repository root. */
  readonly file: string;
  /** `use cache` is shared by every visitor; `use cache: private` would be one visitor's. */
  readonly directive: 'use cache' | 'use cache: remote' | 'use cache: private';
  /**
   * The parameter names, in order: the cache key. A component's are the props it destructures,
   * but Next.js keys on the whole props object it is passed: a prop it never reads still splits
   * entries (`RemoteBlockView` is passed `version` too).
   */
  readonly key: readonly string[];
  /** The tag families its entries carry. */
  readonly families: readonly TagFamily[];
}

export const CACHE_SCOPES = {
  getPage: {
    file: 'apps/web/src/page-builder/get-page.ts',
    directive: 'use cache',
    key: ['slug'],
    families: ['page', 'block'],
  },
  loadBlockData: {
    file: 'apps/web/src/page-builder/load-block.ts',
    directive: 'use cache',
    key: ['id', 'block'],
    families: ['block', 'product'],
  },
  resolveStoredBlocks: {
    file: 'apps/web/src/page-builder/resolve-page.ts',
    directive: 'use cache',
    key: ['blocks'],
    families: ['remote'],
  },
  RemoteBlockView: {
    file: 'apps/web/src/remotes/remote-block.tsx',
    directive: 'use cache',
    key: ['id', 'remote', 'type', 'props', 'raw', 'showFallbacks'],
    families: ['remote'],
  },
  isPreview: {
    file: 'apps/web/src/preview/is-preview.ts',
    directive: 'use cache',
    key: [],
    families: [],
  },
} as const satisfies Record<string, CacheScope>;

export type ScopeName = keyof typeof CACHE_SCOPES;
export type FamiliesOf<S extends ScopeName> = (typeof CACHE_SCOPES)[S]['families'][number];

/**
 * What belongs to one visitor, and so never to a shared scope. `modules`: the stores of visitor
 * state (the server copy of each cart, chapter 11). `headersAllowed`: the one `next/headers` value
 * a shared scope may read, `draftMode`, which Next.js allows in a cache scope (and in Draft Mode
 * stores nothing).
 */
export const VISITOR_STATE: {
  readonly modules: readonly string[];
  readonly headersAllowed: readonly string[];
  readonly words: readonly string[];
} = {
  modules: ['apps/web/src/cart/server-cart.ts'],
  headersAllowed: ['draftMode'],
  words: [
    'account',
    'auth',
    'cart',
    'client',
    'cookie',
    'customer',
    'device',
    'email',
    'header',
    'ip',
    'jwt',
    'member',
    'session',
    'token',
    'user',
    'visitor',
  ],
};

/**
 * The words of a parameter name (`cartId` is cart and id, `USER_ID` is user and id) that name a
 * visitor. A heuristic for review, not a proof: a name it does not know passes, and the reach check
 * of the contract is the stronger of the two.
 */
export function visitorWordsIn(name: string): string[] {
  const words = name
    .split(/[_\-\d]+|(?<=[a-z])(?=[A-Z])/)
    .map((word) => word.toLowerCase().replace(/s$/, ''));
  return words.filter((word) => VISITOR_STATE.words.includes(word));
}
