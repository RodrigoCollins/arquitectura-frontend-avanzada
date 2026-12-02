import { readFileSync } from 'node:fs';
import { hasDirective, importsOf, resolveImport } from './client-boundary';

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
    importsOf(source)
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
