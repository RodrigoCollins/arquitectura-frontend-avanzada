import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clientBoundaryViolations,
  clientEnvReads,
  clientModules,
  importsOf,
} from './client-boundary';

const fixtures = join(import.meta.dirname, '__fixtures__', 'client-boundary');

describe('clientModules', () => {
  it('finds the files whose first statement is "use client", after comments', () => {
    expect(
      clientModules([join(fixtures, 'good')]).map((file) => file.slice(fixtures.length)),
    ).toEqual(['/good/island.ts']);
  });
});

describe('importsOf', () => {
  it('finds static, side-effect, re-exported, dynamic and required modules, in source order', () => {
    const source = [
      "import type { A } from './types';",
      "import 'server-only';",
      "import { b } from './b';",
      "export * from './c';",
      "const d = await import('./d');",
      'const e = require("node:fs");',
    ].join('\n');
    expect(importsOf(source)).toEqual([
      { specifier: './types', typeOnly: true },
      { specifier: 'server-only', typeOnly: false },
      { specifier: './b', typeOnly: false },
      { specifier: './c', typeOnly: false },
      { specifier: './d', typeOnly: false },
      { specifier: 'node:fs', typeOnly: false },
    ]);
  });

  it('reads no import inside a comment, and keeps a URL in a string', () => {
    const source = [
      "/** Follows `import('x')` and `require('y')`. */",
      "// import { z } from 'z';",
      "const url = 'https://example.com'; // then require('w')",
      "import { a } from './a';",
    ].join('\n');
    expect(importsOf(source)).toEqual([{ specifier: './a', typeOnly: false }]);
  });

  it('reads an import after a string that holds a comment opener: strings are not comments', () => {
    const source = [
      "const glob = 'src/*';",
      "const path = 'a//b'; const late = await import('./late');",
      '/** The end. */',
    ].join('\n');
    expect(importsOf(source)).toEqual([{ specifier: './late', typeOnly: false }]);
  });

  it('reads no import written in a string, and a type import in a type position as type-only', () => {
    const source = [
      'const example = `await import("./example")`;',
      "let cart: import('./cart').Cart;",
      'const tpl = await import(`./template`);',
      "import x = require('./legacy');",
    ].join('\n');
    expect(importsOf(source)).toEqual([
      { specifier: './cart', typeOnly: true },
      { specifier: './template', typeOnly: false },
      { specifier: './legacy', typeOnly: false },
    ]);
  });

  it('reads JSX, and a data file or a stylesheet as importing nothing', () => {
    expect(importsOf("import { a } from './a';\nexport const v = <div>{a}</div>;")).toEqual([
      { specifier: './a', typeOnly: false },
    ]);
    expect(importsOf('{ "pages": { "home": [] } }', 'content/pages.json')).toEqual([]);
    expect(importsOf('@import "./tokens.css";', 'styles/globals.css')).toEqual([]);
  });

  it('refuses a module it cannot parse, rather than reading no import in it', () => {
    expect(() => importsOf("import { a } from './a'\nexport const = ;", 'broken.ts')).toThrow(
      'importsOf: cannot parse broken.ts',
    );
  });
});

describe('clientBoundaryViolations', () => {
  it('accepts client-safe modules, type-only imports and Server Actions ("use server" modules)', () => {
    expect(clientBoundaryViolations([join(fixtures, 'good')])).toEqual([]);
  });

  it('names each server-only import a client module reaches, with the chain', () => {
    expect(
      clientBoundaryViolations([join(fixtures, 'bad')]).map((violation) => ({
        ...violation,
        chain: violation.chain.map((file) => file.slice(fixtures.length)),
      })),
    ).toEqual([
      { chain: ['/bad/island.ts'], specifier: 'node:fs' },
      { chain: ['/bad/island.ts', '/bad/data.ts'], specifier: 'server-only' },
      { chain: ['/bad/island.ts', '/bad/data.ts'], specifier: 'next/headers' },
      { chain: ['/bad/island.ts', '/bad/inline-action.ts'], specifier: 'next/headers' },
      { chain: ['/bad/lazy-island.ts', '/bad/late.ts'], specifier: 'server-only' },
      { chain: ['/bad/lazy-island.ts'], specifier: 'node:path' },
    ]);
  });
});

describe('clientEnvReads', () => {
  it('names each non-public environment read a client module reaches, with the chain', () => {
    expect(
      clientEnvReads([join(fixtures, 'env')]).map((read) => ({
        ...read,
        chain: read.chain.map((file) => file.slice(fixtures.length)),
      })),
    ).toEqual([
      { chain: ['/env/island.ts', '/env/config.ts'], read: 'process.env.API_KEY' },
      { chain: ['/env/island.ts', '/env/config.ts'], read: "process.env['DATABASE_URL']" },
      { chain: ['/env/island.ts', '/env/config.ts'], read: 'process.env' },
    ]);
  });

  it('finds none in client-safe modules', () => {
    expect(clientEnvReads([join(fixtures, 'good')])).toEqual([]);
  });
});
