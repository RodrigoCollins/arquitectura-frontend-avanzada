import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { clientBoundaryViolations, clientModules } from './client-boundary';

const fixtures = join(import.meta.dirname, '__fixtures__', 'client-boundary');

describe('clientModules', () => {
  it('finds the files whose first statement is "use client", after comments', () => {
    expect(
      clientModules([join(fixtures, 'good')]).map((file) => file.slice(fixtures.length)),
    ).toEqual(['/good/island.ts']);
  });
});

describe('clientBoundaryViolations', () => {
  it('accepts a client module that reaches only client-safe modules and type-only imports', () => {
    expect(clientBoundaryViolations([join(fixtures, 'good')])).toEqual([]);
  });

  it('names a server-only import reached through a relative module, with the chain', () => {
    expect(
      clientBoundaryViolations([join(fixtures, 'bad')]).map((violation) => ({
        ...violation,
        chain: violation.chain.map((file) => file.slice(fixtures.length)),
      })),
    ).toEqual([
      { chain: ['/bad/island.ts'], specifier: 'node:fs' },
      { chain: ['/bad/island.ts', '/bad/data.ts'], specifier: 'server-only' },
      { chain: ['/bad/island.ts', '/bad/data.ts'], specifier: 'next/headers' },
    ]);
  });
});
