import { existsSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import type { PluginHost } from '@afa/plugins';
import { describe, expect, it } from 'vitest';
import { appRoutes, routeGraph } from '../../../../tooling/route-graph';
import { pluginCatalog } from './catalog';

/**
 * The bundle proof. A route enables plugins by importing them in its `plugins.ts`, so whether a
 * plugin ships with a route is a property of the import graph, decided at build time. For every
 * route this walks the modules its layouts and page import (`routeGraph`, the same resolution as
 * the client boundary test) and checks that the plugins it reaches are exactly the ones its host
 * enables: a plugin a route does not enable is in neither its server render nor its client bundle.
 */
const src = join(import.meta.dirname, '..');
const appDir = join(src, 'app');
const pluginsDir = import.meta.dirname;

/** The plugin directory a module belongs to, or null. */
const pluginOf = (file: string): string | null => {
  const [first, ...rest] = relative(pluginsDir, file).split(sep);
  return rest.length > 0 && first !== undefined && first !== '..' ? first : null;
};

const routes = await Promise.all(
  appRoutes(appDir).map(async ({ route, entries }) => {
    const hostModule = join(dirname(entries.at(-1) ?? appDir), 'plugins.ts');
    const host: PluginHost | null = existsSync(hostModule)
      ? (await import(hostModule)).plugins
      : null;
    const graph = routeGraph(entries);
    const reached = (files: readonly string[]) =>
      [...new Set(files.map(pluginOf).filter((id) => id !== null))].sort();
    return {
      route,
      enabled: [...(host?.ids ?? [])].sort(),
      graph,
      server: reached(graph.server),
      client: reached(graph.client),
    };
  }),
);
const route = (path: string) => {
  const found = routes.find((candidate) => candidate.route === path);
  if (found === undefined) throw new Error(`No route ${path}`);
  return found;
};
const shipped = (path: string) => route(path).graph.client.map((file) => relative(src, file));

describe('plugin bundle proof', () => {
  it('finds the routes', () => {
    expect(routes.map(({ route }) => route)).toEqual(['/', '/care', '/cart']);
  });

  it.each(routes.map((entry) => [entry.route, entry] as const))(
    '%s reaches exactly the plugins it enables, on the server and in the client bundle',
    (_, { enabled, server, client }) => {
      expect(
        [...new Set([...server, ...client])].sort(),
        'Forgotten: step 6 of "Adding a plugin". A route enables a plugin only through createPluginHost in its plugins.ts; no other module of the route may import a plugin',
      ).toEqual(enabled);
    },
  );

  it('ships the client part of an enabled interactive plugin, and only that part', () => {
    expect(shipped('/')).toContain('plugins/notes/notes-panel.tsx');
    expect(shipped('/')).not.toContain('plugins/notes/index.tsx');
    expect(shipped('/')).not.toContain('plugins/edit-in-cms/index.tsx');
  });

  it('keeps the plugins /care does not enable out of its bundle: no notes panel, no CMS link', () => {
    expect(route('/care').enabled).toEqual(['outline', 'share']);
    expect(shipped('/care')).not.toContain('plugins/notes/notes-panel.tsx');
    expect(
      route('/care').graph.server.some((file) => file.includes(`${sep}edit-in-cms${sep}`)),
    ).toBe(false);
  });

  it('never reaches the catalog from a route, which would ship every plugin', () => {
    const catalog = join(pluginsDir, 'catalog.ts');
    const offending = routes
      .filter(({ graph }) => graph.server.includes(catalog) || graph.client.includes(catalog))
      .map(({ route }) => route);
    expect(offending).toEqual([]);
  });

  it('enables only plugins of the catalog', () => {
    const unknown = routes.flatMap(({ enabled }) => enabled.filter((id) => !pluginCatalog.has(id)));
    expect(unknown).toEqual([]);
  });
});
