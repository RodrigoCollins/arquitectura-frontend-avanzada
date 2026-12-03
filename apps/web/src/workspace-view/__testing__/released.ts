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
  {
    version: 2,
    fields: {
      panel: { kind: 'token', pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$', maxLength: 64 },
      select: {
        kind: 'token-set',
        pattern: '^[a-z0-9]+(?:-[a-z0-9]+)*$',
        maxLength: 64,
        maxItems: 8,
      },
    },
  },
];

/**
 * Links as people shared them, with the view each one opens (`viewOf`). Append only: the view
 * of a pinned link never changes, whatever version the codec is in.
 */
export const LINKS: readonly PinnedLink[] = [
  { search: '', means: { panel: '', selected: [] } },
  { search: '?tab=notes&block=grid-1', means: { panel: 'notes', selected: ['grid-1'] } },
  { search: '?block=quote-2', means: { panel: '', selected: ['quote-2'] } },
  {
    search: '?v=2&panel=notes&select=grid-1,quote-1',
    means: { panel: 'notes', selected: ['grid-1', 'quote-1'] },
  },
  { search: '?v=2&select=hero-1', means: { panel: '', selected: ['hero-1'] } },
];
