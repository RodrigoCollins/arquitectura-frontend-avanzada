import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { bundleClient, islandsOf, urlsIn } from './route-bundle';

const repo = join(import.meta.dirname, '..');
const fixtures = join(import.meta.dirname, '__fixtures__', 'route-bundle');
const at = (name: string) => join(fixtures, name);

describe('islandsOf', () => {
  it('keeps the "use client" modules of a client graph: the entries of its bundle', () => {
    expect(islandsOf([at('island.tsx'), at('shared.ts'), at('data-island.tsx')])).toEqual([
      at('island.tsx'),
      at('data-island.tsx'),
    ]);
  });
});

describe('bundleClient', () => {
  const bundle = bundleClient([at('island.tsx')], repo);

  it('bundles the island and what it imports, minified, with the framework left out', async () => {
    const { code, bytes, gzipBytes } = await bundle;
    expect(code).toContain('Added ');
    expect(code).toMatch(/from\s*"react"/);
    expect(code).not.toContain('useState=function');
    expect(bytes).toBe(Buffer.byteLength(code));
    expect(gzipBytes).toBeGreaterThan(0);
    expect(gzipBytes).toBeLessThan(bytes);
  });

  it('builds for production: a development branch and an unused export are gone', async () => {
    const { code } = await bundle;
    expect(code).not.toContain('DEV_ONLY_MARKER');
    expect(code).not.toContain('UNUSED_MARKER');
  });

  it('keeps a Server Action on the server: the island gets a reference, not its code', async () => {
    const { code } = await bundle;
    expect(code).not.toContain('SERVER_ONLY_MARKER');
  });

  it('lists the modules of the repository it holds, heaviest first, by their path', async () => {
    const { modules } = await bundle;
    expect(modules.map(({ file }) => file).sort()).toEqual([
      'tooling/__fixtures__/route-bundle/action.ts',
      'tooling/__fixtures__/route-bundle/island.tsx',
      'tooling/__fixtures__/route-bundle/shared.ts',
    ]);
    const sizes = modules.map(({ bytes }) => bytes);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
  });

  it('counts a module an island loads lazily: every chunk the route can ship', async () => {
    const { code, modules } = await bundleClient([at('lazy-island.tsx')], repo);
    expect(code).toContain('HEAVY_MARKER');
    expect(modules.map(({ file }) => file)).toContain(
      'tooling/__fixtures__/route-bundle/heavy.tsx',
    );
  });

  it('carries the data a client module imports: the text and the URLs of the JSON', async () => {
    const { code, modules } = await bundleClient([at('data-island.tsx')], repo);
    expect(code).toContain('Enamel mug');
    expect(urlsIn(code)).toEqual(['https://supplier.example.com/mug']);
    expect(modules.map(({ file }) => file)).toContain(
      'tooling/__fixtures__/route-bundle/catalog.json',
    );
  });
});

describe('urlsIn', () => {
  it('finds each absolute URL once, in order', () => {
    expect(
      urlsIn('a="https://a.example/x?y=1";b=`http://b.example`;c="https://a.example/x?y=1"'),
    ).toEqual(['https://a.example/x?y=1', 'http://b.example']);
  });
});
