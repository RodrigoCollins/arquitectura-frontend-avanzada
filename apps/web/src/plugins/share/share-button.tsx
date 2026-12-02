'use client';

import { useState } from 'react';

/**
 * Shares the page with the Web Share API, or copies its link. An error boundary does not catch an
 * event handler, so the handler catches its own errors and says so in the live region.
 */
export function ShareButton({ path, title }: { path: string; title: string }) {
  const [status, setStatus] = useState('');
  const onClick = async () => {
    const url = new URL(path, window.location.origin).href;
    try {
      if (typeof navigator.share === 'function') {
        await navigator.share({ title, url });
        setStatus('Shared');
        return;
      }
      await navigator.clipboard.writeText(url);
      setStatus('Link copied');
    } catch (error) {
      // The visitor closed the share sheet: nothing to announce.
      if (error instanceof DOMException && error.name === 'AbortError') return;
      setStatus('Could not share this page');
    }
  };
  return (
    <div className="share">
      <button type="button" aria-label={`Share ${title}`} onClick={onClick}>
        Share
      </button>
      <output aria-live="polite">{status}</output>
    </div>
  );
}
