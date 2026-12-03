/**
 * The cache tags of the app, as an API. A tag names data that cache entries hold; a mutation of
 * that data expires every entry that holds it. Each family names what one tag covers and who owns
 * it: the team whose data it is, and so whose change must expire it. Which scopes carry a family
 * is `CACHE_SCOPES` (`scopes.ts`); which mutations expire it is `INVALIDATIONS`
 * (`invalidations.ts`). Framework-free: `next-cache.ts` hands the tags to Next.js.
 */
export interface TagFamilyRule {
  /** What one tag of the family covers. */
  readonly covers: string;
  /** Whose data it is: who must expire it when the data changes. */
  readonly owner: string;
  /** Why no mutation expires it yet. Only a family with a reason may go unexpired. */
  readonly unexpiredBecause?: string;
}

export const TAG_FAMILIES = {
  block: {
    covers: 'one block instance on a page: its stored props and the data its loader read',
    owner: 'the page builder (the renderer adds it; a block never declares it)',
  },
  page: {
    covers: 'one stored page: its title and the list of its blocks',
    owner: 'the content source',
  },
  product: {
    covers: 'one product of the catalog, as a block loader read it',
    owner: 'the catalog',
  },
  remote: {
    covers: 'what one remote resolved or rendered',
    owner: "the remote's team",
    unexpiredBecause:
      'a release reaches a running server only on a restart (Node keeps the modules it imported), so expiring remote:<name> alone would re-render with the old release; the deploy hook that restarts and expires is in AGENTS.md, "Planned", Remotes',
  },
} as const satisfies Record<string, TagFamilyRule>;

export type TagFamily = keyof typeof TAG_FAMILIES;
export type TagOf<F extends TagFamily> = `${F}:${string}`;
export type CacheTag = TagOf<TagFamily>;

/** Next.js skips a longer tag with only a console warning (`cacheTag` reference, "Limits"). */
export const MAX_TAG_LENGTH = 256;

/** The one place each tag is spelled. */
export const tags = {
  block: (id: string): TagOf<'block'> => `block:${id}`,
  page: (slug: string): TagOf<'page'> => `page:${slug}`,
  product: (sku: string): TagOf<'product'> => `product:${sku}`,
  remote: (name: string): TagOf<'remote'> => `remote:${name}`,
};

/**
 * The declared family of a tag, or null: an undeclared family, an empty id, a space anywhere or a
 * tag longer than Next.js keeps. The family is read with `Object.hasOwn`, so `toString:x` is not one.
 */
export function familyOf(tag: string): TagFamily | null {
  if (tag.length > MAX_TAG_LENGTH || /\s/.test(tag)) return null;
  const colon = tag.indexOf(':');
  if (colon <= 0 || colon === tag.length - 1) return null;
  const family = tag.slice(0, colon);
  return Object.hasOwn(TAG_FAMILIES, family) ? (family as TagFamily) : null;
}

export class UndeclaredTagError extends TypeError {
  override readonly name = 'UndeclaredTagError';
}

/**
 * A tag from outside the types (a block's `cache.tags`, a webhook's body), checked against the
 * families a scope or a mutation declares. Throws rather than drops it: a dropped tag is an entry
 * no mutation can expire, and nobody notices until the data changes.
 */
export function cacheTagOf<F extends TagFamily>(tag: string, families: readonly F[]): TagOf<F> {
  const family = familyOf(tag);
  if (family === null || !(families as readonly TagFamily[]).includes(family)) {
    throw new UndeclaredTagError(
      `cache tag ${JSON.stringify(tag)} is not of a family this scope declares (${families.join(', ')})`,
    );
  }
  return tag as TagOf<F>;
}
