import { join } from 'node:path';
import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The sync core runs in every runtime of the repository, so it imports nothing outside itself and
 * names no global that only one runtime has. An adapter that needs one lives with its runtime.
 */
const srcDir = import.meta.dirname;

coreBoundaryContract(
  {
    name: 'the sync core',
    srcDir,
    why: 'the sync core imports nothing outside itself; an adapter goes with its runtime',
    runtimeFree: true,
  },
  ['engine.ts', 'machine.ts', 'receiver.ts'],
);

coreBoundaryContract(
  {
    name: 'the sync test support',
    srcDir: join(srcDir, 'testing'),
    withTests: true,
    why: 'the clock and the network of testing/ import vitest and the core, nothing else',
    mayImport: ({ specifier }) => specifier === 'vitest' || /^\.\.\/[^.]/.test(specifier),
  },
  ['fake-clock.ts'],
);
