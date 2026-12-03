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
  it('walks every folder of the core, and leaves out tests and test support', () => {
    expect(coreFilesOf(rule()).map(({ path }) => path)).toEqual([
      'adapters/deep.ts',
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

  it('names a relative import that leaves the core: the deep import no exports map stops', () => {
    const files = [{ path: 'a.ts', source: "import { x } from '../../web/src/cart';" }];
    expect(importFindings(files, rule())).toEqual(['a.ts imports ../../web/src/cart']);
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
