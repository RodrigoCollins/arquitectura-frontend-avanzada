import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  type CoreRule,
  coreFilesOf,
  globalFindings,
  importFindings,
  runtimeGlobalsIn,
} from './core-boundary';

/**
 * Each case plants one violation and checks that the guard names it, or plants a harmless line
 * and checks that the guard stays quiet: a guard is code, and its tests are what say it guards.
 */
const fixture = join(import.meta.dirname, '__fixtures__', 'core-boundary', 'core');

const rule = (overrides: Partial<CoreRule> = {}): CoreRule => ({
  name: 'the test core',
  srcDir: fixture,
  why: 'the test core stands alone',
  ...overrides,
});

const names = (source: string) => runtimeGlobalsIn(source).map(({ name }) => name);

describe('coreFilesOf', () => {
  it('walks every folder of the core, and leaves out tests and the test support at its root', () => {
    expect(coreFilesOf(rule()).map(({ path }) => path)).toEqual([
      'adapters/clock.ts',
      'adapters/deep.ts',
      'adapters/testing/fake.ts',
      'flat.ts',
      'rule.ts',
    ]);
  });

  it('keeps the tests in, for a rule over test support whose tests import what it does', () => {
    expect(coreFilesOf(rule({ withTests: true })).map(({ path }) => path)).toEqual([
      'adapters/clock.ts',
      'adapters/deep.ts',
      'adapters/testing/fake.ts',
      'flat.test.ts',
      'flat.ts',
      'rule.ts',
    ]);
  });

  it('leaves out what the rule says is outside the core', () => {
    const files = coreFilesOf(rule({ outside: (path) => path.startsWith('adapters/') }));
    expect(files.map(({ path }) => path)).toEqual(['flat.ts', 'rule.ts']);
  });
});

describe('importFindings', () => {
  it('names a package import in a nested folder, the one a flat directory read never saw', () => {
    expect(importFindings(coreFilesOf(rule()), rule())).toEqual(['adapters/deep.ts imports zod']);
  });

  it('lets a relative import stay inside the core, from any folder', () => {
    const files = [
      { path: 'a.ts', source: "import { b } from './nested/b';" },
      { path: 'nested/b.ts', source: "export { a } from '../a';" },
    ];
    expect(importFindings(files, rule())).toEqual([]);
  });

  it('lets a module import the index of its own folder or of the folder above, inside the core', () => {
    const files = [
      { path: 'nested/b.ts', source: "import { a } from '..';\nimport { c } from '.';" },
    ];
    expect(importFindings(files, rule())).toEqual([]);
  });

  it('names a relative import that leaves the core: the deep import no exports map stops', () => {
    const files = [
      { path: 'a.ts', source: "import { x } from '../../web/src/cart';" },
      { path: 'b.ts', source: "import { y } from '..';" },
    ];
    expect(importFindings(files, rule())).toEqual([
      'a.ts imports ../../web/src/cart',
      'b.ts imports ..',
    ]);
  });

  it('counts dynamic import() and require() as imports', () => {
    const files = [
      { path: 'a.ts', source: "const lazy = () => import('react');\nconst fs = require('fs');" },
    ];
    expect(importFindings(files, rule())).toEqual(['a.ts imports react', 'a.ts imports fs']);
  });

  it('asks the rule about the rest, with the import and its kind', () => {
    const files = [
      {
        path: 'a.ts',
        source: "import type { Spec } from '@standard-schema/spec';\nimport { z } from 'zod';",
      },
    ];
    const typesOnly = rule({
      mayImport: ({ specifier, typeOnly }) => specifier === '@standard-schema/spec' && typeOnly,
    });
    expect(importFindings(files, typesOnly)).toEqual(['a.ts imports zod']);
  });
});

describe('runtimeGlobalsIn', () => {
  it('names each global of one runtime, with its line', () => {
    const source = [
      'const store = localStorage;',
      'const now = Date.now();',
      'const id = crypto.randomUUID();',
      'setTimeout(run, 10);',
    ].join('\n');
    expect(runtimeGlobalsIn(source)).toEqual([
      { name: 'localStorage', line: 1 },
      { name: 'Date.now', line: 2 },
      { name: 'crypto', line: 3 },
      { name: 'setTimeout', line: 4 },
    ]);
  });

  it('names the clock and the dice however they are spelled', () => {
    expect(
      names(
        'new Date(); Date(); Math.random(); Date["now"](); const { now } = Date; globalThis.x;',
      ),
    ).toEqual(['new Date()', 'Date()', 'Math.random', 'Date.now', 'Date.now', 'globalThis']);
  });

  it('lets a date from a value through: new Date(0) and Date.UTC are pure', () => {
    expect(names('new Date(0); Date.UTC(2026, 0, 1); Date.parse(text);')).toEqual([]);
  });

  it('names a shorthand property, which is a read of the global', () => {
    expect(names('export const ports = { fetch };')).toEqual(['fetch']);
  });

  it('names a read in a default value of a destructured binding', () => {
    expect(names('const { load = fetch } = ports;')).toEqual(['fetch']);
  });

  it('names a dynamic import(): a core loads nothing at run time', () => {
    expect(names("const lazy = () => import('./engine');")).toEqual(['import()']);
  });

  it('stays quiet on a string, a comment, a property, a key, a method and a type', () => {
    const source = [
      "const message = 'the window closed';",
      '// localStorage is an adapter',
      'port.fetch(); const o = { fetch: run }; class K { crypto() {} }',
      'let store: Storage | undefined; type Clock = { setTimeout: number };',
    ].join('\n');
    expect(names(source)).toEqual([]);
  });

  it.each([
    'process',
    'window',
    'self',
    'document',
    'location',
    'history',
    'navigation',
    'navigator',
    'localStorage',
    'sessionStorage',
    'indexedDB',
    'globalThis',
    'global',
    'require',
    'Buffer',
    'fetch',
    'crypto',
    'performance',
    'setTimeout',
    'setInterval',
    'setImmediate',
    'queueMicrotask',
    'requestAnimationFrame',
    'structuredClone',
    'eval',
  ])('names %s', (name) => {
    expect(names(`export const read = () => ${name};`)).toEqual([name]);
  });

  it('names a global read as a computed key or a computed member, and one re-exported', () => {
    expect(names('const a = cache[fetch]; const b = { [crypto]: 1 }; export { process };')).toEqual(
      ['fetch', 'crypto', 'process'],
    );
  });

  it('names a global read through a TypeScript expression', () => {
    expect(
      names(
        '(fetch as F)(url); crypto!.randomUUID(); const t = setTimeout<number>; x = process satisfies P;',
      ),
    ).toEqual(['fetch', 'crypto', 'setTimeout', 'process']);
  });

  it('names a global read in TypeScript code that runs: an enum, a namespace, a parameter property, export =', () => {
    const source = [
      'enum Stamp { At = Date.now() }',
      "namespace Net { export const get = () => fetch('/'); }",
      'class Timer { constructor(private later = setTimeout) {} }',
      'export = crypto;',
    ].join('\n');
    expect(runtimeGlobalsIn(source)).toEqual([
      { name: 'Date.now', line: 1 },
      { name: 'fetch', line: 2 },
      { name: 'setTimeout', line: 3 },
      { name: 'crypto', line: 4 },
    ]);
  });

  it('stays quiet on everything TypeScript erases, and on the names an enum or a namespace gives', () => {
    const source = [
      'interface Port { fetch: (url: string) => Promise<Response>; }',
      'type Clock = { setTimeout: number };',
      'declare function process(): void;',
      'class K implements Window { [crypto: string]: unknown }',
      'function f<T extends Storage>(x: T): typeof localStorage { return x as unknown as typeof window; }',
      'const p = make<typeof fetch>();',
      'class B extends Base<typeof performance> {}',
      "declare module 'navigator' { const history: string; }",
      'enum Kind { fetch = 1 }',
      'namespace Net { export const a = 1; }',
      'enum document {}',
      'namespace location {}',
      'export const g = () => [document, location];',
    ].join('\n');
    expect(names(source)).toEqual([]);
  });

  it('names an ambient declaration of a global, and still names its reads: declare is not a port', () => {
    expect(
      names(
        "declare const config: Config;\ndeclare const localStorage: Storage;\nlocalStorage.getItem('cart');",
      ),
    ).toEqual(['declare localStorage', 'localStorage']);
  });

  it("stays quiet on a re-export from another module: it names that module's export", () => {
    expect(names("export { fetch, window as view } from './net';")).toEqual([]);
  });

  it('stays quiet on a class field, a label and an exported alias', () => {
    const source = [
      'class K { fetch = 1; static window = 2 }',
      'process: for (;;) { if (ready) continue process; break process; }',
      'const store = 1;',
      'export { store as localStorage };',
    ].join('\n');
    expect(names(source)).toEqual([]);
  });

  it.each([
    ['a default', 'function f(fetch = load) {}'],
    ['a rest parameter', 'function f(...fetch: F[]) {}'],
    ['an array pattern', 'const [fetch] = ports;'],
    ['a renamed property', 'const { load: fetch } = ports;'],
    ['an object rest', 'const { ...fetch } = ports;'],
    ['a catch', 'try { run(); } catch (fetch) {}'],
    ['a default import', "import fetch from './fetch';"],
    ['a named import', "import { load as fetch } from './fetch';"],
    ['a namespace import', "import * as fetch from './fetch';"],
    ['a class', 'class fetch {}'],
    ['a function', 'function fetch() {}'],
    ['a function expression', 'const load = function fetch() {};'],
    ['an arrow parameter', 'const load = (fetch: F) => fetch;'],
  ])('stays quiet on a name the module declares in %s', (_, declaration) => {
    expect(names(`${declaration}\nexport const go = () => fetch(url);`)).toEqual([]);
  });

  it('reads a .ts file as TypeScript, never as TSX: a type assertion is not a tag', () => {
    expect(
      runtimeGlobalsIn('const v = <T,>(x: unknown) => <T>x;\nfetch(url);', 'index.ts'),
    ).toEqual([{ name: 'fetch', line: 2 }]);
  });

  it('stays quiet on a name the module declares itself: a parameter is a port', () => {
    expect(names('export function load(fetch: Fetch) { return fetch(url); }')).toEqual([]);
  });

  it('reads TSX too', () => {
    expect(runtimeGlobalsIn('const a = <b>{window.name}</b>;', 'view.tsx')).toEqual([
      { name: 'window', line: 1 },
    ]);
  });

  it('adds the names a rule asks for', () => {
    expect(runtimeGlobalsIn('new URLSearchParams(q);', 'a.ts', ['URLSearchParams'])).toEqual([
      { name: 'URLSearchParams', line: 1 },
    ]);
  });
});

/**
 * What the guard cannot see, pinned so that nobody believes it does. Each is a deliberate way
 * around it, not an accident: the guard is there for mistakes, and review for the rest.
 */
describe('runtimeGlobalsIn: known blind spots', () => {
  it('does not see the global object reached through the Function constructor', () => {
    expect(names("const g = Function('return this')(); g.fetch(url);")).toEqual([]);
  });

  it('does not see a global read where the module declares the same name elsewhere', () => {
    expect(
      names('function f(fetch: F) { return fetch; }\nexport const g = () => fetch(url);'),
    ).toEqual([]);
  });
});

describe('globalFindings', () => {
  it('names the file and the line of each global', () => {
    const files = [
      { path: 'engine.ts', source: 'export const id = () =>\n  Math.random();' },
      { path: 'adapters/web.ts', source: 'export const read = () => localStorage;' },
    ];
    expect(globalFindings(files, rule({ runtimeFree: true }))).toEqual([
      'engine.ts:2 names Math.random',
      'adapters/web.ts:1 names localStorage',
    ]);
  });

  it('checks nothing for a core that may name globals', () => {
    const files = [{ path: 'worker.ts', source: 'export const go = () => fetch(url);' }];
    expect(globalFindings(files, rule())).toEqual([]);
  });
});
