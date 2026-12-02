import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { routeGraph } from './route-graph';

const fixtures = join(import.meta.dirname, '__fixtures__', 'route-graph');
const relative = (files: readonly string[]) => files.map((file) => file.slice(fixtures.length + 1));

describe('routeGraph', () => {
  const graph = routeGraph([join(fixtures, 'page.ts')]);

  it('follows the server modules of the route, Server Actions included', () => {
    expect(relative(graph.server)).toEqual([
      'action.ts',
      'page.ts',
      'plugins/a/index.ts',
      'plugins/a/server-thing.ts',
      'secret.ts',
    ]);
  });

  it('puts each "use client" module and what it imports in the client bundle, except Server Actions', () => {
    expect(relative(graph.client)).toEqual(['plugins/a/island.ts', 'shared.ts']);
  });

  it('never reaches a module the route imports only as a type', () => {
    expect([...graph.server, ...graph.client].some((file) => file.includes('plugins/b'))).toBe(
      false,
    );
  });
});
