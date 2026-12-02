'use client';

import { Component, type ReactNode } from 'react';
import { PluginFallbackView } from './plugin-fallback-view';
import { reportPluginFallback } from './report-plugin-fallback';

interface Props {
  readonly plugin: string;
  readonly slot: string;
  readonly showFallback: boolean;
  readonly children: ReactNode;
}

interface State {
  /** What the contribution threw in the browser; null while it renders. */
  readonly message: string | null;
}

function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return 'unprintable thrown value';
  }
}

/**
 * Isolates one contribution in the browser: if its client part throws while rendering, only it
 * is replaced (by nothing in production, a note in development) and the error is reported as a
 * `client` fallback. React has no function form of an error boundary, so this is a class. It does
 * not catch event handlers, async code or server rendering (react.dev, "Error boundaries"): an
 * island handles its own event errors, and `host.render` guards the server part.
 */
export class PluginBoundary extends Component<Props, State> {
  override state: State = { message: null };

  static getDerivedStateFromError(error: unknown): State {
    return { message: messageOf(error) };
  }

  override componentDidCatch(error: unknown): void {
    const { plugin, slot } = this.props;
    reportPluginFallback({ plugin, slot, stage: 'client', message: messageOf(error) });
  }

  override render(): ReactNode {
    const { plugin, slot, showFallback, children } = this.props;
    if (this.state.message === null) return children;
    return showFallback ? (
      <PluginFallbackView fallback={{ plugin, slot, stage: 'client' }} />
    ) : null;
  }
}
