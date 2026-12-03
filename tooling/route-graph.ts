import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { dirname, join, relative, sep } from 'node:path';
import { hasDirective, importsOf, resolveImport } from './client-boundary.ts';

/**
 * What a route ships, statically. From the route's modules (its layouts and its page), follow
 * every value import, dynamic `import()` and `require()` through relative paths and `@afa/*`
 * packages:
 *
 * - `server`: the modules the server renders the route with. It runs Server Actions too.
 * - `client`: every `'use client'` module the server reaches, and everything those import, which
 *   is what the bundler puts in the route's client bundle. A `'use server'` module is not
 *   followed from the client: the browser gets a reference to its actions, never their code.
 *
 * A module the route imports only as a type is erased and reaches neither. Packages outside the
 * workspace (React, Next.js) are not followed. Paths are absolute and sorted.
 */
export interface RouteGraph {
  readonly server: readonly string[];
  readonly client: readonly string[];
}

export function routeGraph(entries: readonly string[]): RouteGraph {
  const server = new Set<string>();
  const client = new Set<string>();
  const valueImports = (file: string, source: string) =>
    importsOf(source, file)
      .filter(({ typeOnly }) => !typeOnly)
      .map(({ specifier }) => resolveImport(file, specifier))
      .filter((target) => target !== null);

  const visitClient = (file: string) => {
    if (client.has(file)) return;
    const source = readFileSync(file, 'utf8');
    if (hasDirective(source, 'use server')) return;
    client.add(file);
    for (const target of valueImports(file, source)) visitClient(target);
  };
  const visitServer = (file: string) => {
    if (server.has(file)) return;
    const source = readFileSync(file, 'utf8');
    if (hasDirective(source, 'use client')) {
      visitClient(file);
      return;
    }
    server.add(file);
    for (const target of valueImports(file, source)) visitServer(target);
  };

  for (const entry of entries) visitServer(entry);
  return { server: [...server].sort(), client: [...client].sort() };
}

export interface AppRoute {
  /** The URL path: `/`, `/care`. */
  readonly route: string;
  /** What Next.js renders for it: the layouts from the app root down, then the page. */
  readonly entries: readonly string[];
}

/** Every `page.tsx` under an App Router folder, sorted by path. Route groups are not handled. */
export function appRoutes(appDir: string): AppRoute[] {
  const pagesUnder = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return pagesUnder(path);
      return entry.name === 'page.tsx' ? [path] : [];
    });
  return pagesUnder(appDir)
    .map((page) => {
      const folders = relative(appDir, dirname(page)).split(sep).filter(Boolean);
      const layouts = [appDir, ...folders.map((_, i) => join(appDir, ...folders.slice(0, i + 1)))]
        .map((folder) => join(folder, 'layout.tsx'))
        .filter((layout) => existsSync(layout));
      return { route: `/${folders.join('/')}`, entries: [...layouts, page] };
    })
    .sort((a, b) => (a.route < b.route ? -1 : a.route > b.route ? 1 : 0));
}
