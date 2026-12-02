import { blockTag, type Result } from '@afa/registry';
import type { ContentSource } from '../content/content-source';
import { pageTag } from '../page-builder/page-tags';

export type PublishError = 'not-in-preview' | 'unknown-block';

export interface PublishDependencies {
  readonly content: ContentSource;
  /** Expires one cache tag now (`updateTag` in a Next.js Server Action). */
  readonly invalidate: (tag: string) => void;
  /** Whether the request is in preview (`draftMode().isEnabled`). */
  readonly isDraft: () => Promise<boolean>;
}

/**
 * Publishes one block from preview and expires as little as it can. A block the published page
 * already holds: `block:<id>` alone, the tag that page entry and the block's data share, so the
 * other blocks keep their cache entries. A block it never held (its first publish): the page entry
 * is not tagged with it yet, so `page:<slug>` expires too, or visitors would never see it. Returns
 * the expired tags.
 */
export function publishBlockWith({ content, invalidate, isDraft }: PublishDependencies) {
  return async (slug: string, id: string): Promise<Result<readonly string[], PublishError>> => {
    if (!(await isDraft())) return { ok: false, error: 'not-in-preview' };
    const published = await content.getPage(slug, 'published');
    const isNew = !(published?.blocks.some((block) => block.id === id) ?? false);
    if (!(await content.publishBlock(slug, id))) return { ok: false, error: 'unknown-block' };
    const tags = isNew ? [blockTag(id), pageTag(slug)] : [blockTag(id)];
    for (const tag of tags) invalidate(tag);
    return { ok: true, value: tags };
  };
}
