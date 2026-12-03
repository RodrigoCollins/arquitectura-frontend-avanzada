import type { UrlHistory } from './url-history';
import {
  MAX_SELECTED,
  searchOf,
  viewOf,
  type WorkspaceState,
  type WorkspaceView,
  withBlockToggled,
  withPanel,
  workspaceUrl,
} from './workspace-url';

/** The view and the two changes the workspace makes to it. */
export interface WorkspaceControl extends WorkspaceView {
  /** `MAX_SELECTED` blocks are selected: another one cannot be added. */
  readonly full: boolean;
  /**
   * Opens a panel through the URL; `first` is the route's first panel, written as none. `false`
   * when the URL cannot name the panel: the caller keeps it.
   */
  showPanel(key: string, first: string | undefined): boolean;
  /** Selects or clears a block, as a new history entry: Back undoes a selection. */
  toggleBlock(id: string): void;
}

/**
 * Puts the canonical query of the address bar's link back in the address bar, in place: a link
 * people shared may be old, reordered or partly invalid, and the bar shows what it means now.
 */
export function canonicalize(urls: UrlHistory): void {
  const search = urls.search();
  const canonical = searchOf(workspaceUrl.decode(search).canonical);
  if (canonical !== search) urls.write(canonical, 'replace');
}

/** The view of `state`, and its changes written to the address bar through `urls`. */
export function controlOf(state: WorkspaceState, urls: UrlHistory): WorkspaceControl {
  const write = (next: WorkspaceState, mode: 'push' | 'replace') =>
    urls.write(searchOf(workspaceUrl.encode(next)), mode);
  return {
    ...viewOf(state),
    full: state.select.length >= MAX_SELECTED,
    showPanel(key, first) {
      const next = withPanel(state, key, first);
      if (next === state) return false;
      write(next, 'replace');
      return true;
    },
    toggleBlock: (id) => write(withBlockToggled(state, id), 'push'),
  };
}
