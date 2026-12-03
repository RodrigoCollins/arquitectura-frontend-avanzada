import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The server function core is framework-free: no Next.js, no React, no schema library. A host
 * brings the session and the transport ('use server' in Next.js, a route in another framework),
 * so the same contract holds wherever the function is exposed.
 */
coreBoundaryContract(
  {
    name: 'the server function core',
    srcDir: import.meta.dirname,
    why: 'the server function core imports only "import type" from @standard-schema/spec and itself; the host owns the framework',
    mayImport: ({ specifier, typeOnly }) => specifier === '@standard-schema/spec' && typeOnly,
  },
  ['define-server-function.ts', 'policy.ts', 'redact.ts'],
);
