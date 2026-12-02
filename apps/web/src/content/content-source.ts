/**
 * The port the page builder reads pages through. A headless CMS, a database or the in-memory
 * adapter of the companion app implement it; the renderer never knows which.
 */

/** One block instance of a page. `block` is untrusted: the registry validates it. */
export interface StoredBlock {
  /** Stable across edits and versions: it names the block's cache tag (`block:<id>`). */
  readonly id: string;
  readonly block: unknown;
}

export interface StoredPage {
  readonly slug: string;
  readonly title: string;
  readonly blocks: readonly StoredBlock[];
}

export type ContentVersion = 'published' | 'draft';

export interface ContentSource {
  /** The page as visitors (`published`) or editors in preview (`draft`) see it, or null. */
  getPage(slug: string, version: ContentVersion): Promise<StoredPage | null>;
  /** The ids of the blocks whose draft is not what is published, in page order. */
  pendingBlocks(slug: string): Promise<readonly string[]>;
  /** Publishes the draft of one block. False when the page or the block does not exist. */
  publishBlock(slug: string, id: string): Promise<boolean>;
}
