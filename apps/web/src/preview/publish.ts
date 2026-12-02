import { blockTag } from '@afa/registry';
import { defineServerFunction, fail, ok } from '@afa/server-functions';
import { z } from 'zod';
import type { ContentSource } from '../content/content-source';
import { pageTag } from '../page-builder/page-tags';
import { draftEditor } from '../server-functions/policies';

/** Slugs and block ids are kebab-case, at most 64 characters (AGENTS.md, "Cache tags"). */
const kebab = z
  .string()
  .max(64)
  .regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const publishBlockInput = z.object({ slug: kebab, id: kebab });

export interface PublishDependencies {
  readonly content: ContentSource;
  /** Expires one cache tag now (`updateTag` in a Next.js Server Action). */
  readonly invalidate: (tag: string) => void;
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
      const tags: readonly string[] = isNew ? [blockTag(id), pageTag(slug)] : [blockTag(id)];
      for (const tag of tags) invalidate(tag);
      return ok(tags);
    },
  });
}
