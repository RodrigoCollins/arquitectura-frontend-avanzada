import { blockTag, type Result } from '@afa/registry';
import type { ContentSource } from '../content/content-source';

export type PublishError = 'not-in-preview' | 'unknown-block';

export interface PublishDependencies {
  readonly content: ContentSource;
  /** Expires one cache tag now (`updateTag` in a Next.js Server Action). */
  readonly invalidate: (tag: string) => void;
  /** Whether the request is in preview (`draftMode().isEnabled`). */
  readonly isDraft: () => Promise<boolean>;
}

/**
 * Publishes one block from preview and invalidates that block alone: the page entry that holds it
 * and its data share `block:<id>`, so the other blocks keep their cache entries.
 */
export function publishBlockWith({ content, invalidate, isDraft }: PublishDependencies) {
  return async (slug: string, id: string): Promise<Result<string, PublishError>> => {
    if (!(await isDraft())) return { ok: false, error: 'not-in-preview' };
    if (!(await content.publishBlock(slug, id))) return { ok: false, error: 'unknown-block' };
    const tag = blockTag(id);
    invalidate(tag);
    return { ok: true, value: tag };
  };
}
