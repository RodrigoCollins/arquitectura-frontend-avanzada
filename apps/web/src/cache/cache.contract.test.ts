import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { cacheScopesIn, firstArgumentsOf, namedImportsOf } from '../../../../tooling/cache-scopes';
import { filesUnder, importsOf, resolveImport } from '../../../../tooling/client-boundary';
import { INVALIDATIONS } from './invalidations';
import { CACHE_SCOPES, type CacheScope, VISITOR_STATE, visitorWordsIn } from './scopes';

const repo = join(import.meta.dirname, '..', '..', '..', '..');
const src = join(repo, 'apps', 'web', 'src');
const read = (file: string) => readFileSync(file, 'utf8');

const found = filesUnder(src).flatMap((file) =>
  cacheScopesIn(read(file), file).map((site) => ({ file: relative(repo, file), ...site })),
);
/** What expires or tags an entry in Next.js 16: only `next-cache.ts` may call it. */
const TAG_APIS = ['cacheTag', 'updateTag', 'revalidateTag', 'revalidatePath', 'refresh', '*'];
const NEXT_CACHE = 'apps/web/src/cache/next-cache.ts';
const modules = filesUnder(src).map((file) => ({
  file: relative(repo, file),
  source: read(file),
}));

const declared: (CacheScope & { readonly name: string })[] = Object.entries(CACHE_SCOPES).map(
  ([name, scope]) => ({ name, ...scope }),
);

/**
 * Every module a scope's module reaches by value (relative paths and `@afa/*` exports), with the
 * names it imports from `next/headers`. Over the whole module, not the one function: the check
 * errs on the side of finding too much.
 */
function reach(file: string): { files: string[]; headers: string[] } {
  const files = new Set<string>();
  const headers: string[] = [];
  const visit = (path: string) => {
    if (files.has(path)) return;
    files.add(path);
    const source = read(path);
    headers.push(...namedImportsOf(source, 'next/headers', path));
    for (const { specifier, typeOnly } of importsOf(source, path)) {
      const target = typeOnly ? null : resolveImport(path, specifier);
      if (target !== null) visit(target);
    }
  };
  visit(join(repo, file));
  return { files: [...files].map((path) => relative(repo, path)), headers };
}

describe('cache contract', () => {
  it('declares every cache scope of the app, and no scope the code does not have', () => {
    expect(
      found.map(({ file, name }) => `${file}#${name}`).sort(),
      'Forgotten: step 1 of "Adding a cache scope". Declare the scope in CACHE_SCOPES of apps/web/src/cache/scopes.ts: its key, its directive and the tag families it carries',
    ).toEqual(declared.map(({ file, name }) => `${file}#${name}`).sort());
  });

  it.each(declared)('$name keys on the parameters it declares, under its directive', (scope) => {
    const site = found.find(({ file, name }) => file === scope.file && name === scope.name);
    expect(
      { directive: site?.directive, key: site?.params },
      'Forgotten: step 2 of "Adding a cache scope". The parameters are the cache key: declare each one, so a reviewer sees what an entry is shared by',
    ).toEqual({ directive: scope.directive, key: scope.key });
  });

  it.each(declared.filter(({ directive }) => directive !== 'use cache: private'))(
    '$name, shared by every visitor, keys on nothing that names one',
    ({ key }) => {
      expect(
        key.filter((param) => visitorWordsIn(param).length > 0),
        'A shared cache entry is served to every visitor whose request computes the same key: keep one visitor\'s data out of it, or make the scope "use cache: private" (AGENTS.md, "Cache tags")',
      ).toEqual([]);
    },
  );

  it.each(declared.filter(({ directive }) => directive !== 'use cache: private'))(
    '$name, shared by every visitor, reaches no visitor state',
    ({ file }) => {
      const { files, headers } = reach(file);
      expect(
        {
          modules: files.filter((path) => VISITOR_STATE.modules.includes(path)),
          headers: headers.filter((name) => !VISITOR_STATE.headersAllowed.includes(name)),
        },
        'A shared scope must not read a visitor: cookies() and headers() fail inside it at run time, and a store of visitors (the cart) is read outside it and never passed in (AGENTS.md, "Cache tags")',
      ).toEqual({ modules: [], headers: [] });
    },
  );

  it('hands tags to Next.js from one module, apps/web/src/cache/next-cache.ts', () => {
    expect(
      modules.flatMap(({ file, source }) =>
        file === NEXT_CACHE
          ? []
          : namedImportsOf(source, 'next/cache', file)
              .filter((name) => TAG_APIS.includes(name))
              .map((name) => `${file}: ${name}`),
      ),
      'Tag a scope with tagScope and expire a tag with expire, from apps/web/src/cache/next-cache.ts: a tag spelled anywhere else is one no table declares (AGENTS.md, "Cache tags")',
    ).toEqual([]);
  });

  it('tags each scope from its own module, by its declared name', () => {
    const scopes: Readonly<Record<string, { readonly file: string }>> = CACHE_SCOPES;
    expect(
      modules.flatMap(({ file, source }) =>
        firstArgumentsOf(source, 'tagScope', file)
          .filter((name) => name === null || scopes[name]?.file !== file)
          .map((name) => `${file}: tagScope(${JSON.stringify(name)})`),
      ),
      'Forgotten: step 1 of "Adding a cache scope". A scope tags its own entry: call tagScope with the literal name of the scope this module declares',
    ).toEqual([]);
  });

  it('expires each mutation from the module its row names', () => {
    const mutations: Readonly<Record<string, { readonly file: string }>> = INVALIDATIONS;
    expect(
      modules.flatMap(({ file, source }) =>
        firstArgumentsOf(source, 'expire', file)
          .filter((name) => name === null || mutations[name]?.file !== file)
          .map((name) => `${file}: expire(${JSON.stringify(name)})`),
      ),
      'Forgotten: step 4 of "Adding a cache scope". A mutation expires its tags from the module its row of INVALIDATIONS names, with its literal name',
    ).toEqual([]);
  });
});
