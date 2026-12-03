import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The worker runs on an edge runtime, not on Node: it imports the cart domain and its own modules,
 * nothing else. Its `tsconfig.json` has no Node types, so `process` does not compile there; this
 * test covers what types do not see, an import of a `node:` module or of a package.
 */
coreBoundaryContract(
  {
    name: 'the edge worker',
    srcDir: import.meta.dirname,
    why: 'the edge worker has web-platform globals and the cart domain only',
    mayImport: ({ specifier }) => specifier === '@afa/cart',
  },
  ['worker.ts', 'http.ts'],
);
