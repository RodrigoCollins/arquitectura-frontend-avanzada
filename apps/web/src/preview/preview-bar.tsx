import { draftMode } from 'next/headers';
import { content } from '../content/content';
import { PublishButton } from './publish-button';

/**
 * The editor's bar in preview: one publish button per block whose draft is not published. It
 * reads Draft Mode, a request-time value, so the page renders it inside its own Suspense.
 */
export async function PreviewBar({ slug }: { slug: string }) {
  const { isEnabled } = await draftMode();
  if (!isEnabled) return null;
  const pending = await content.pendingBlocks(slug);
  return (
    <aside className="preview-bar" aria-label="Preview">
      <p>Preview: you see the drafts, and nothing you see here is cached.</p>
      {pending.length === 0 ? (
        <p>Every block is published.</p>
      ) : (
        <ul>
          {pending.map((id) => (
            <li key={id}>
              <PublishButton slug={slug} id={id} />
            </li>
          ))}
        </ul>
      )}
      <a href="/api/preview/exit">Exit preview</a>
    </aside>
  );
}
