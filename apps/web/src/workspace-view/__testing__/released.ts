import type { VersionDescription } from '@afa/url-state';
import type { PinnedLink } from '@afa/url-state/testing';

/**
 * Every version of the workspace URL that ever shipped, as `workspaceUrl.describe()` printed it.
 * Append only: a shipped link lives in tickets, chats and bookmarks we cannot see.
 */
export const RELEASED: readonly VersionDescription[] = [
  {
    version: 1,
    fields: {
      tab: { kind: 'choice', values: ['outline', 'notes'], default: 'outline' },
      block: { kind: 'token', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 64 },
    },
  },
];

/** Links as people shared them, with what each must keep meaning. Append only. */
export const LINKS: readonly PinnedLink[] = [
  { search: '', state: { tab: 'outline', block: '' }, canonical: '' },
  {
    search: '?tab=notes&block=grid-1',
    state: { tab: 'notes', block: 'grid-1' },
    canonical: 'tab=notes&block=grid-1',
  },
  {
    search: '?block=quote-2',
    state: { tab: 'outline', block: 'quote-2' },
    canonical: 'block=quote-2',
  },
];
