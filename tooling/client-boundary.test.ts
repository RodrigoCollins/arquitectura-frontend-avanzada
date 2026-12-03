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
