/** What the share popover says after an action. `kind` picks the animation of the message. */
export interface ShareResult {
  readonly kind: 'done' | 'failed';
  readonly message: string;
}

/** The parts of `navigator` it uses, passed in so the behaviour is tested without a browser. */
export interface ShareTarget {
  readonly share?: (data: { title: string; url: string }) => Promise<void>;
  readonly clipboard?: { writeText(text: string): Promise<void> };
}

const copy = async (url: string, target: ShareTarget, done: string): Promise<ShareResult> => {
  try {
    if (target.clipboard === undefined) throw new Error('no clipboard');
    await target.clipboard.writeText(url);
    return { kind: 'done', message: done };
  } catch {
    return { kind: 'failed', message: 'Could not copy the link' };
  }
};

/**
 * Copies or shares the page's link. Never throws: an event handler is outside any error
 * boundary, so every failure becomes a message. `null` when the visitor closed the share sheet,
 * which is not worth announcing.
 */
export async function shareLink(
  action: 'copy' | 'share',
  page: { readonly title: string; readonly url: string },
  target: ShareTarget,
): Promise<ShareResult | null> {
  if (action === 'copy') return copy(page.url, target, 'Link copied');
  if (target.share === undefined) {
    return copy(page.url, target, 'This browser cannot share: link copied');
  }
  try {
    await target.share({ title: page.title, url: page.url });
    return { kind: 'done', message: 'Shared' };
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    return { kind: 'failed', message: 'Could not share this page' };
  }
}
