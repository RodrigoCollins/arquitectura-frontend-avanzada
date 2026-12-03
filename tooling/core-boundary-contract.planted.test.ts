import { join } from 'node:path';
import { coreBoundaryContract } from './core-boundary-contract';

/**
 * The harness every boundaries test runs, against a planted core: a package import in a
 * subfolder, a timer, and a module the rule expects and the folder does not have.
 * `tooling/planted.test.ts` runs this file apart and pins which of its tests fail.
 */
const srcDir = join(import.meta.dirname, '__fixtures__', 'core-boundary', 'core');

coreBoundaryContract(
  { name: 'the planted core', srcDir, why: 'the planted core stands alone', runtimeFree: true },
  ['missing.ts'],
);

// The same folder without its adapters: nothing to find, so nothing fails.
coreBoundaryContract(
  {
    name: 'the planted clean core',
    srcDir,
    why: 'the planted core stands alone',
    runtimeFree: true,
    outside: (path) => path.startsWith('adapters/'),
  },
  ['flat.ts'],
);
