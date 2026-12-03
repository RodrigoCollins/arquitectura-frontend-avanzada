import { federation } from '@module-federation/vite';
import { defineConfig } from 'vite';

/**
 * The reviews remote as a Module Federation 2 build: `remoteEntry.js`, an `mf-manifest.json` the
 * host reads before it loads any code, and one expose per version of the contract. React and
 * its JSX runtime are singletons the host provides; zod is shared when the host's version fits,
 * and otherwise the remote loads the copy it ships.
 */
export default defineConfig({
  // The production JSX runtime, whatever NODE_ENV says: a build under a test runner must share
  // the same modules as the one CI deploys (`react/jsx-runtime`, never `jsx-dev-runtime`).
  oxc: { jsx: { runtime: 'automatic', development: false } },
  build: {
    target: 'es2024',
    // An ES module per chunk and no HTML page: the host imports the entry, nothing else runs.
    rolldownOptions: { input: {} },
  },
  plugins: [
    federation({
      name: 'reviews',
      filename: 'remoteEntry.js',
      manifest: true,
      dts: false,
      exposes: { './blocks-v1': './src/blocks-v1.ts' },
      shared: {
        react: { singleton: true, requiredVersion: '^19.3.0' },
        'react/jsx-runtime': { singleton: true, requiredVersion: '^19.3.0' },
        zod: { singleton: false, requiredVersion: '^4.6.0' },
      },
    }),
  ],
});
