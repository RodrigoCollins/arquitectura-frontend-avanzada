import { describe, expect, it } from 'vitest';
import { cacheScopesIn, firstArgumentsOf, namedImportsOf } from './cache-scopes';

describe('cacheScopesIn', () => {
  it('finds each function whose body starts with a cache directive, with its parameters', () => {
    const source = [
      "import { cacheLife } from 'next/cache';",
      'export async function getPage(slug: string) {',
      "  'use cache';",
      "  cacheLife('max');",
      '  return slug;',
      '}',
      'export async function View({ id, props }: { id: string; props: unknown }) {',
      "  'use cache: remote';",
      '  return id;',
      '}',
      'export const quote = async (lines: string[], currency = "EUR") => {',
      "  'use cache: private';",
      '  return lines;',
      '};',
      'async function plain(x: number) { return x; }',
    ].join('\n');
    expect(cacheScopesIn(source, 'scopes.tsx')).toEqual([
      { name: 'getPage', directive: 'use cache', params: ['slug'] },
      { name: 'View', directive: 'use cache: remote', params: ['id', 'props'] },
      { name: 'quote', directive: 'use cache: private', params: ['lines', 'currency'] },
    ]);
  });

  it('reports a module-level directive as the whole module, and a directive in a string as none', () => {
    expect(cacheScopesIn("'use cache';\nexport async function a() {}", 'a.ts')).toEqual([
      { name: '*', directive: 'use cache', params: [] },
    ]);
    expect(cacheScopesIn('export function a() { return "\'use cache\'"; }', 'b.ts')).toEqual([]);
  });

  it('names a parameter it cannot read, so a key is never guessed', () => {
    const source = "export async function f(...rest: string[]) { 'use cache'; return rest; }";
    expect(cacheScopesIn(source, 'f.ts')).toEqual([
      { name: 'f', directive: 'use cache', params: ['?'] },
    ]);
  });
});

describe('namedImportsOf', () => {
  it('lists the names a module imports from a specifier, by their exported name', () => {
    const source = [
      "import { cacheLife, cacheTag as tag } from 'next/cache';",
      "import type { Metadata } from 'next';",
      "import * as cache from 'next/cache';",
      "import { draftMode } from 'next/headers';",
    ].join('\n');
    expect(namedImportsOf(source, 'next/cache', 'a.ts')).toEqual(['cacheLife', 'cacheTag', '*']);
    expect(namedImportsOf(source, 'next/headers', 'a.ts')).toEqual(['draftMode']);
    expect(namedImportsOf(source, 'next', 'a.ts')).toEqual([]);
  });

  it('counts a re-export from the specifier as an import of its names', () => {
    const source = "export { updateTag } from 'next/cache';\nexport * from 'next/cache';";
    expect(namedImportsOf(source, 'next/cache', 'a.ts')).toEqual(['updateTag', '*']);
  });
});

describe('a file that is not a script', () => {
  it('has no cache scope and imports nothing: a JSON file the graph reaches', () => {
    const json = '{ "pages": { "home": {} } }';
    expect(cacheScopesIn(json, 'pages.json')).toEqual([]);
    expect(namedImportsOf(json, 'next/headers', 'pages.json')).toEqual([]);
  });
});

describe('firstArgumentsOf', () => {
  it('lists the first argument of each call to a function, a string literal or null', () => {
    const source = [
      "tagScope('getPage', tags.page(slug));",
      'tagScope(name, tag);',
      "other.tagScope('nope');",
      "expire('publishBlock', tag);",
      'const f = () => tagScope(`loadBlockData`);',
    ].join('\n');
    expect(firstArgumentsOf(source, 'tagScope', 'a.ts')).toEqual([
      'getPage',
      null,
      'loadBlockData',
    ]);
    expect(firstArgumentsOf(source, 'expire', 'a.ts')).toEqual(['publishBlock']);
  });
});
