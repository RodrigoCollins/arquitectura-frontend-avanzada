import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The plugin core is framework-free: no React, no Next.js, no package at all. The host brings the
 * renderer and declares its slots by augmentation, so this package never names them.
 */
coreBoundaryContract(
  {
    name: 'the plugin core',
    srcDir: import.meta.dirname,
    runtimeFree: true,
    why: 'the plugin core imports nothing outside itself; the host owns the renderer',
  },
  ['define-plugin.ts', 'host.ts'],
);
