import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { PluginBoundary } from './plugin-boundary';

const boundary = (showFallback: boolean) =>
  new PluginBoundary({ plugin: 'share', slot: 'page.actions', showFallback, children: 'Share' });

/**
 * React runs an error boundary only in the browser (it catches nothing while rendering on the
 * server), and this suite has no DOM: it checks the class's own steps, as React calls them.
 */
describe('PluginBoundary', () => {
  afterEach(() => vi.restoreAllMocks());

  it('renders its contribution while nothing threw', () => {
    expect(renderToStaticMarkup(boundary(false).render())).toBe('Share');
  });

  it('keeps what threw as its state', () => {
    expect(PluginBoundary.getDerivedStateFromError(new Error('boom'))).toEqual({ message: 'boom' });
    expect(PluginBoundary.getDerivedStateFromError('plain')).toEqual({ message: 'plain' });
  });

  it('then renders nothing in production, and a note in development', () => {
    const production = boundary(false);
    production.state = { message: 'boom' };
    expect(production.render()).toBeNull();
    const development = boundary(true);
    development.state = { message: 'boom' };
    expect(renderToStaticMarkup(development.render())).toContain(
      'aria-label="Plugin share could not render"',
    );
  });

  it('reports it as a client fallback of its plugin and slot', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    boundary(false).componentDidCatch(new Error('boom'));
    expect(warn).toHaveBeenCalledExactlyOnceWith(
      '[plugin-fallback]',
      JSON.stringify({ plugin: 'share', slot: 'page.actions', stage: 'client', message: 'boom' }),
    );
  });
});
