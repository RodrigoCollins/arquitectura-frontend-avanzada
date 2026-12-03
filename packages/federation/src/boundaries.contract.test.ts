import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The host's side of federation is data in, data out: it reads a manifest and decides. It imports
 * nothing, not even the Module Federation runtime, which only the host's composition root loads.
 */
coreBoundaryContract(
  {
    name: 'the federation core',
    srcDir: import.meta.dirname,
    runtimeFree: true,
    why: "@afa/federation imports only its own modules; loading a remote is the host's job",
  },
  ['manifest.ts', 'negotiate.ts'],
);
