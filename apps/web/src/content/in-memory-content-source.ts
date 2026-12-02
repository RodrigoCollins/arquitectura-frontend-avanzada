import type { ContentSource, ContentVersion, StoredBlock, StoredPage } from './content-source';

/** One block as an editor keeps it: what visitors see (null: never published) and the draft. */
export interface SeedBlock {
  readonly id: string;
  readonly published: unknown;
  readonly draft: unknown;
}

export interface ContentSeed {
  readonly pages: Readonly<
    Record<string, { readonly title: string; readonly blocks: readonly SeedBlock[] }>
  >;
}

/** A block id becomes the cache tag `block:<id>`: short, kebab-case, safe in a URL and a log. */
const BLOCK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const MAX_BLOCK_ID_LENGTH = 64;
/**
 * A page's cache entry is tagged with the page and with every block it holds, and Next.js keeps
 * at most 128 tags per `cacheTag` call (it drops the rest): one page tag plus 127 block tags.
 */
export const MAX_BLOCKS_PER_PAGE = 127;

interface MutableBlock {
  readonly id: string;
  published: unknown;
  readonly draft: unknown;
}

function validate(slug: string, blocks: readonly SeedBlock[]): void {
  if (blocks.length > MAX_BLOCKS_PER_PAGE) {
    throw new Error(
      `Page "${slug}" has ${blocks.length} blocks; at most ${MAX_BLOCKS_PER_PAGE} fit its cache tags.`,
    );
  }
  const seen = new Set<string>();
  for (const { id } of blocks) {
    if (!BLOCK_ID.test(id) || id.length > MAX_BLOCK_ID_LENGTH) {
      throw new Error(
        `Page "${slug}": block id "${id}" must be kebab-case, at most ${MAX_BLOCK_ID_LENGTH} characters.`,
      );
    }
    if (seen.has(id)) throw new Error(`Page "${slug}": duplicate block id "${id}".`);
    seen.add(id);
  }
}

/**
 * An in-memory CMS for the companion app and the tests: no network, no external service. It
 * copies the seed and every page it returns, so no caller can change what it stores.
 */
export function createInMemoryContentSource(
  seed: ContentSeed,
  options: { readonly latencyMs?: number } = {},
): ContentSource {
  const pages = new Map<string, { title: string; blocks: MutableBlock[] }>();
  for (const [slug, page] of Object.entries(seed.pages)) {
    validate(slug, page.blocks);
    pages.set(slug, { title: page.title, blocks: structuredClone([...page.blocks]) });
  }
  const latency = () => new Promise<void>((resolve) => setTimeout(resolve, options.latencyMs ?? 0));

  return {
    async getPage(slug: string, version: ContentVersion): Promise<StoredPage | null> {
      await latency();
      const page = pages.get(slug);
      if (page === undefined) return null;
      const blocks: StoredBlock[] = page.blocks.flatMap(({ id, published, draft }) => {
        const block = version === 'draft' ? draft : published;
        return block === null ? [] : [{ id, block: structuredClone(block) }];
      });
      return { slug, title: page.title, blocks };
    },
    async pendingBlocks(slug: string): Promise<readonly string[]> {
      const blocks = pages.get(slug)?.blocks ?? [];
      return blocks
        .filter(({ published, draft }) => JSON.stringify(published) !== JSON.stringify(draft))
        .map(({ id }) => id);
    },
    async publishBlock(slug: string, id: string): Promise<boolean> {
      const block = pages.get(slug)?.blocks.find((candidate) => candidate.id === id);
      if (block === undefined) return false;
      block.published = structuredClone(block.draft);
      return true;
    },
  };
}
