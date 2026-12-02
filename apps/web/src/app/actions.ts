'use server';

import { updateTag } from 'next/cache';
import { draftMode } from 'next/headers';
import { content } from '../content/content';
import { publishBlockWith } from '../preview/publish';

const publish = publishBlockWith({
  content,
  // A Server Action is the only place `updateTag` runs: the editor's next read waits for the
  // published block instead of being served the stale one.
  invalidate: updateTag,
  isDraft: async () => (await draftMode()).isEnabled,
});

/** Publishes one block from the preview bar. Every Server Action is a public endpoint. */
export async function publishBlock(formData: FormData): Promise<void> {
  const slug = formData.get('slug');
  const id = formData.get('id');
  if (typeof slug !== 'string' || typeof id !== 'string') return;
  const result = await publish(slug, id);
  if (!result.ok) console.warn('[publish-block]', result.error, `${slug}/${id}`);
}
