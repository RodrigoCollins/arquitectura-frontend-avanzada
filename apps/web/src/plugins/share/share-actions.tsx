'use client';

import { addTransitionType, startTransition, useState, ViewTransition } from 'react';
import { type ShareResult, shareLink } from './share-link';

/**
 * The two actions inside the share popover. The popover itself needs no script (`@afa/ui`); this
 * island only copies or shares, and announces the result.
 *
 * The message enters inside a Transition tagged with its kind (`addTransitionType`), so its
 * `<ViewTransition>` animates a success and a failure differently. A plain `setState` would not
 * animate at all: only a Transition, Suspense or `useDeferredValue` activates a ViewTransition
 * (react.dev, `<ViewTransition>`). Where the browser has no View Transitions, the message still
 * changes, without the animation.
 */
export function ShareActions({ path, title }: { path: string; title: string }) {
  const [result, setResult] = useState<(ShareResult & { readonly id: number }) | null>(null);
  const run = async (action: 'copy' | 'share') => {
    // The query is the workspace view, already canonical in the address bar: the link opens it.
    const url = new URL(`${path}${window.location.search}`, window.location.origin).href;
    const next = await shareLink(action, { title, url }, navigator);
    if (next === null) return;
    startTransition(() => {
      addTransitionType(`share-${next.kind}`);
      setResult((previous) => ({ ...next, id: (previous?.id ?? 0) + 1 }));
    });
  };
  return (
    <div className="share">
      <button type="button" onClick={() => run('copy')}>
        Copy link
      </button>
      <button type="button" onClick={() => run('share')}>
        Share…
      </button>
      <output aria-live="polite">
        {result === null ? null : (
          <ViewTransition
            key={result.id}
            enter={{
              'share-done': 'share-status-in',
              'share-failed': 'share-status-alert',
              default: 'none',
            }}
            exit="none"
          >
            <span className="share__status">{result.message}</span>
          </ViewTransition>
        )}
      </output>
    </div>
  );
}
