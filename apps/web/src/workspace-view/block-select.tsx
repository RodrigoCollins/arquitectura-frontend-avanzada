'use client';

import { use } from 'react';
import { WorkspaceViewContext } from './workspace-view';

/** Selects a block through the URL, so a link can point a colleague at it. */
export function BlockSelect({ id }: { id: string }) {
  const workspace = use(WorkspaceViewContext);
  if (workspace === null) return null;
  const selected = workspace.selected.includes(id);
  return (
    <button
      type="button"
      className="block__select"
      aria-pressed={selected}
      aria-label={`Select block ${id}`}
      onClick={() => workspace.toggleBlock(id)}
    >
      {selected ? 'selected' : 'select'}
    </button>
  );
}
