import { join } from 'node:path';
import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The codec runs wherever a URL is read: a Server Component, a client island, an edge worker, a
 * script that checks links. So it imports nothing outside itself and names no global of one
 * runtime: the URL comes in as a string, and the adapter that reads the address bar lives in the
 * app that has one.
 */
const srcDir = import.meta.dirname;

coreBoundaryContract(
  {
    name: 'the URL codec',
    srcDir,
    why: 'the URL codec imports nothing outside itself; the address bar is an adapter of the app',
    runtimeFree: true,
    alsoGlobals: ['URL', 'URLSearchParams'],
  },
  ['codec.ts', 'errors.ts', 'kinds.ts', 'version.ts'],
);

coreBoundaryContract(
  {
    name: 'the URL contract suite',
    srcDir: join(srcDir, 'testing'),
    withTests: true,
    why: 'the contract suite of testing/ imports vitest, fast-check and the core, nothing else',
    mayImport: ({ specifier }) =>
      ['vitest', 'fast-check'].includes(specifier) || /^\.\.\/[^.]/.test(specifier),
  },
  ['url-contract.ts'],
);
