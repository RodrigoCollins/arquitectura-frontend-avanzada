'use server';

import { updateTag } from 'next/cache';
import { draftMode } from 'next/headers';

/** A Server Action: a client island may import it, the client gets a reference, not the code. */
export async function publish(tag: string): Promise<void> {
  if ((await draftMode()).isEnabled) updateTag(tag);
}
