import type { ReactNode } from 'react';

/** What every page action receives: the page it acts on. */
export interface PageActionProps {
  readonly slug: string;
  readonly title: string;
  /** The page's path on this site (`/`, `/care`): an island builds the absolute URL from it. */
  readonly path: string;
}

/** What a block toolbar button receives: the block, and whether the editor is in preview. */
export interface BlockToolbarProps {
  readonly slug: string;
  readonly id: string;
  /** The block type, or `~fallback` for a block that did not resolve. */
  readonly type: string;
  readonly preview: boolean;
}

/** What a sidebar panel receives: the page and its blocks, in page order. */
export interface SidebarPanelProps {
  readonly slug: string;
  readonly blocks: readonly { readonly id: string; readonly type: string }[];
}

/**
 * The extension points of the page builder, declared by augmenting `@afa/plugins`: a plugin that
 * contributes to another slot, or reads props a slot does not pass, does not compile. Adding a
 * slot is one entry here plus the place that renders it.
 */
declare module '@afa/plugins' {
  interface Slots {
    'page.actions': { readonly props: PageActionProps };
    'block.toolbar': { readonly props: BlockToolbarProps };
    /** Each panel is a tab of the sidebar: its `label` names the tab. */
    'sidebar.panels': { readonly props: SidebarPanelProps; readonly label: string };
  }
  interface Register {
    /** A contribution renders on the server; only the client modules it imports ship. */
    readonly node: ReactNode;
  }
}
