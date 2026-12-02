'use client';

import { useActionState } from 'react';
import { publishBlock } from '../app/actions';
import { publishMessage } from './publish-message';

/**
 * The publish form of one block in the preview bar. The island imports the Server Action, so the
 * client gets a reference (an action ID), never its code; it receives two strings as props and
 * shows the typed answer the action returns.
 */
export function PublishButton({ slug, id }: { slug: string; id: string }) {
  const [answer, action, pending] = useActionState(publishBlock, null);
  return (
    <form action={action} className="preview-bar__publish">
      <input type="hidden" name="slug" value={slug} />
      <input type="hidden" name="id" value={id} />
      <button type="submit" disabled={pending}>
        Publish block:{id}
      </button>
      <output aria-live="polite">{answer === null ? null : publishMessage(answer)}</output>
    </form>
  );
}
