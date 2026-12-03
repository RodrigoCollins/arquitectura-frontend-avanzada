import { defineServerFunction, fail, ok } from '@afa/server-functions';
import { z } from 'zod';
import type { ExpiresOf } from '../cache/invalidations';
import { type TagOf, tags } from '../cache/tags';
import type { ContentSource } from '../content/content-source';
import { draftEditor } from '../server-functions/policies';

/** Slugs and block ids are kebab-case, at most 64 characters (AGENTS.md, "Cache tags"). */
const kebab = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const publishBlockInput = z.object({ slug: kebab, id: kebab });

export interface PublishDependencies {
  readonly content: ContentSource;
  /** Expires one cache tag of the families `publishBlock` may expire (`expire` in `next-cache.ts`). */
  readonly invalidate: (tag: TagOf<ExpiresOf<'publishBlock'>>) => void;
}

/**
 * Publishes one block from preview and expires as little as it can. A block the published page
 * already holds: `block:<id>` alone, the tag that page entry and the block's data share, so the
 * other blocks keep their cache entries. A block it never held (its first publish): the page entry
 * is not tagged with it yet, so `page:<slug>` expires too, or visitors would never see it. Returns
 * the expired tags. Only the draft-mode editor may call it (`draftEditor`).
 */
export function publishBlockFunction({ content, invalidate }: PublishDependencies) {
  return defineServerFunction({
    name: 'publishBlock',
    input: publishBlockInput,
    policy: draftEditor,
    handler: async ({ slug, id }) => {
      const published = await content.getPage(slug, 'published');
      const isNew = !(published?.blocks.some((block) => block.id === id) ?? false);
      if (!(await content.publishBlock(slug, id))) return fail({ code: 'UNKNOWN_BLOCK' });
      const expired: readonly TagOf<ExpiresOf<'publishBlock'>>[] = isNew
        ? [tags.block(id), tags.page(slug)]
        : [tags.block(id)];
      for (const tag of expired) invalidate(tag);
      return ok(expired);
    },
  });
}
