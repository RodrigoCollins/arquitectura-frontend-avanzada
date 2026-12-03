import { join } from 'node:path';
import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The cart core runs in every runtime of the repository, so it imports nothing outside itself and
 * names no global that only one runtime has. An adapter that needs one lives with its runtime.
 */
const srcDir = import.meta.dirname;

coreBoundaryContract(
  {
    name: 'the cart core',
    srcDir,
    why: 'the cart core imports nothing outside itself; an adapter goes with its runtime',
    runtimeFree: true,
  },
  ['cart.ts', 'ports.ts', 'pricing.ts', 'service.ts'],
);

coreBoundaryContract(
  {
    name: 'the cart contract suites',
    srcDir: join(srcDir, 'testing'),
    withTests: true,
    why: 'the contract suites of testing/ import vitest and the core, nothing else',
    mayImport: ({ specifier }) => specifier === 'vitest' || /^\.\.\/[^.]/.test(specifier),
  },
  ['cart-repository.contract.ts', 'price-list.contract.ts'],
);
