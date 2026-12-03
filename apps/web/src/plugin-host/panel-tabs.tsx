'use client';

import { Activity, type KeyboardEvent, type ReactNode, use, useId, useState } from 'react';
import { WorkspaceViewContext } from '../workspace-view/workspace-view';

export interface Panel {
  readonly key: string;
  readonly label: string;
  /** Rendered on the server: a client component receives it as a prop, as markup. */
  readonly content: ReactNode;
}

/**
 * The sidebar's tabs. Each panel sits in an `<Activity>`: a hidden panel keeps its React state and
 * its DOM (a half-written note survives a switch of tab) while its Effects are cleaned up, which
 * unmounting with `{selected && panel}` would lose. The server HTML holds the visible panel only
 * (`panel-tabs.test.tsx`); the hidden ones mount in the browser.
 */
export function PanelTabs({ label, panels }: { label: string; panels: readonly Panel[] }) {
  const base = useId();
  // In a workspace the URL says which panel is open; a panel the URL cannot name is kept here.
  const workspace = use(WorkspaceViewContext);
  const [chosen, setChosen] = useState<string | null>(null);
  const wanted = chosen ?? workspace?.panel ?? panels[0]?.key;
  const active = panels.some(({ key }) => key === wanted) ? wanted : panels[0]?.key;
  const choose = (key: string) => setChosen(workspace?.showPanel(key, panels[0]?.key) ? null : key);
  const tabId = (key: string) => `${base}-tab-${key}`;
  const panelId = (key: string) => `${base}-panel-${key}`;

  /** Arrow keys move between tabs and select them (WAI-ARIA tabs, automatic activation). */
  const onKeyDown = (event: KeyboardEvent, index: number) => {
    const step = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    event.preventDefault();
    const next = panels[(index + step + panels.length) % panels.length];
    if (next === undefined) return;
    choose(next.key);
    document.getElementById(tabId(next.key))?.focus();
  };

  return (
    <div className="panel-tabs">
      <div role="tablist" aria-label={label} className="panel-tabs__list">
        {panels.map(({ key, label: tab }, index) => (
          <button
            key={key}
            type="button"
            role="tab"
            id={tabId(key)}
            aria-selected={key === active}
            aria-controls={panelId(key)}
            tabIndex={key === active ? 0 : -1}
            onClick={() => choose(key)}
            onKeyDown={(event) => onKeyDown(event, index)}
          >
            {tab}
          </button>
        ))}
      </div>
      {panels.map(({ key, content }) => (
        <div
          key={key}
          role="tabpanel"
          id={panelId(key)}
          aria-labelledby={tabId(key)}
          hidden={key !== active}
          className="panel-tabs__panel"
        >
          <Activity mode={key === active ? 'visible' : 'hidden'}>{content}</Activity>
        </div>
      ))}
    </div>
  );
}
