import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  assetsIn,
  cacheTagsIn,
  pendingBoundariesIn,
  readBuiltRoute,
  shellFindings,
} from './built-shell';

const fixture = join(import.meta.dirname, '__fixtures__', 'built-shell');

describe('pendingBoundariesIn', () => {
  it('counts the Suspense boundaries the HTML leaves waiting, not the ones in a payload script', () => {
    const html =
      '<body><!--$?--><template id="B:0"></template><div>Loading</div><!--/$-->' +
      '<!--$--><p>done</p><!--/$--><script>self.__next_f.push([1,"<!--$?-->"])</script></body>';
    expect(pendingBoundariesIn(html)).toBe(1);
  });

  it('counts a boundary that fell back to the client too: its content also arrives later', () => {
    expect(pendingBoundariesIn('<!--$!--><template></template><div>Loading</div><!--/$-->')).toBe(
      1,
    );
  });
});

describe('assetsIn', () => {
  it('lists the scripts a modern browser loads, the legacy ones apart, and the stylesheets', () => {
    const html =
      '<link rel="stylesheet" href="/_next/static/chunks/s.css"/>' +
      '<link rel="preload" as="script" href="/_next/static/chunks/a.js"/>' +
      '<script src="/_next/static/chunks/a.js" async=""></script>' +
      '<script src="/_next/static/chunks/legacy.js" noModule=""></script>';
    expect(assetsIn(html)).toEqual({
      scripts: ['static/chunks/a.js'],
      legacyScripts: ['static/chunks/legacy.js'],
      stylesheets: ['static/chunks/s.css'],
      unknown: [],
    });
  });

  it('drops a query from a build file, and names a source outside the build it cannot measure', () => {
    const html =
      '<script src="/_next/static/chunks/a.js?dpl=abc" async=""></script>' +
      '<script src="https://cdn.example/x.js" async=""></script>' +
      '<link rel="stylesheet" href="/shop/_next/static/chunks/s.css"/>';
    expect(assetsIn(html)).toEqual({
      scripts: ['static/chunks/a.js'],
      legacyScripts: [],
      stylesheets: [],
      unknown: ['https://cdn.example/x.js', '/shop/_next/static/chunks/s.css'],
    });
  });
});

describe('cacheTagsIn', () => {
  it("reads the route's cache tags, without the implicit tags of its path", () => {
    const meta = { headers: { 'x-next-cache-tags': '_N_T_/layout,_N_T_/,page:home,block:hero-1' } };
    expect(cacheTagsIn(meta)).toEqual(['page:home', 'block:hero-1']);
    expect(cacheTagsIn({ headers: {} })).toEqual([]);
    expect(cacheTagsIn('not a meta file')).toEqual([]);
  });
});

describe('readBuiltRoute', () => {
  it('measures one prerendered route of a build folder', () => {
    expect(readBuiltRoute(fixture, '/care')).toEqual({
      route: '/care',
      htmlBytes: 364,
      firstLoadJs: { bytes: 26, gzip: expect.any(Number) },
      legacyJsBytes: 33,
      cssBytes: 22,
      pendingBoundaries: 0,
      cacheTags: ['page:care', 'block:care-hero', 'price:KETTLE-1'],
      unmeasured: [],
    });
  });
});

describe('shellFindings', () => {
  const built = readBuiltRoute(fixture, '/care');
  const isDeclared = (tag: string) => !tag.startsWith('price:');

  it('names each budget the route goes over, and each tag no family declares', () => {
    expect(
      shellFindings(built, { htmlBytes: 300, firstLoadJsBytes: 10, cssBytes: 100 }, isDeclared),
    ).toEqual([
      '/care: 364 B of HTML, over its budget of 300 B',
      '/care: 26 B of JavaScript on first load, over its budget of 10 B',
      '/care: cache tag "price:KETTLE-1" is of no declared family: nothing expires it',
    ]);
  });

  it('names a Suspense boundary the static HTML leaves waiting', () => {
    expect(
      shellFindings(
        { ...built, pendingBoundaries: 2 },
        { htmlBytes: 1000, firstLoadJsBytes: 1000, cssBytes: 1000 },
        () => true,
      ),
    ).toEqual([
      '/care: 2 Suspense boundaries wait in the static HTML: what they hold streams in later and shifts the page',
    ]);
  });

  it('names an asset it could not measure, so a budget never passes on 0 B', () => {
    expect(
      shellFindings(
        { ...built, unmeasured: ['https://cdn.example/x.js'] },
        { htmlBytes: 1000, firstLoadJsBytes: 1000, cssBytes: 1000 },
        () => true,
      ),
    ).toEqual([
      '/care: loads https://cdn.example/x.js, which is not a file of the build: its bytes are not counted',
    ]);
  });
});
