import type { RemoteContract } from '@afa/federation';
import * as React from 'react';
import * as jsxRuntime from 'react/jsx-runtime';
import * as zod from 'zod';

/** A module the host hands to its remotes: the version it announces, and the module itself. */
export type SharedProvision = Readonly<
  Record<string, { readonly version: string; readonly lib: () => unknown }>
>;

/** The versions the host announces. `host-shared.test.ts` holds them to the installed ones. */
export const HOST_VERSIONS = { react: '19.3.1', zod: '4.6.7' } as const;

/**
 * What the page builder shares with every remote. On the server these are the modules of the
 * render that runs the remote's views: in a Next.js server bundle, `react` is its react-server
 * build, so a remote's Server Components render with exactly the React of the page around them.
 */
export const hostShared: SharedProvision = {
  react: { version: HOST_VERSIONS.react, lib: () => React },
  'react/jsx-runtime': { version: HOST_VERSIONS.react, lib: () => jsxRuntime },
  zod: { version: HOST_VERSIONS.zod, lib: () => zod },
};

/** Version 1 of the contract between the page builder and a remote that contributes blocks. */
export const blocksContract: RemoteContract = {
  expose: './blocks-v1',
  singletons: ['react', 'react/jsx-runtime'],
};
