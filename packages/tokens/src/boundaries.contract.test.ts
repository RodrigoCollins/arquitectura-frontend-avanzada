import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The compiler is pure: it reads token trees and returns text. Only the two modules that touch
 * the disk, `build.ts` and `cli.ts`, may import from Node.
 */
coreBoundaryContract(
  {
    name: 'the token compiler',
    srcDir: import.meta.dirname,
    why: 'the compiler reads no disk and no package; build.ts and cli.ts do',
    outside: (path) => path === 'build.ts' || path === 'cli.ts',
    mayImport: ({ specifier }) => specifier.startsWith('../generated/'),
  },
  ['compile.ts', 'resolve.ts', 'css.ts'],
);
