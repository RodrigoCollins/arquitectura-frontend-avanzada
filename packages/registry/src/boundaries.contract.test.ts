import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The registry core is library-agnostic: it may import only the Standard Schema TYPES and its
 * own modules. Schema libraries (zod, valibot) belong to the blocks and the tests.
 */
coreBoundaryContract(
  {
    name: 'the registry core',
    srcDir: import.meta.dirname,
    runtimeFree: true,
    why: 'the core depends only on "import type" from @standard-schema/spec; move schema-library code to src/blocks/ or a test',
    outside: (path) => path.startsWith('blocks/'),
    mayImport: ({ specifier, typeOnly }) => specifier === '@standard-schema/spec' && typeOnly,
  },
  ['registry.ts', 'define-block.ts', 'load.ts'],
);
