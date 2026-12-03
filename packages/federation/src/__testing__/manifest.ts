/**
 * Test support: an `mf-manifest.json` in the shape @module-federation/vite 1.25.2 writes, cut to
 * one shared module and one expose. The real one of the reviews remote is checked in
 * `apps/reviews-remote`, built.
 */
export const manifestFixture = () => ({
  id: 'reviews',
  name: 'reviews',
  metaData: {
    name: 'reviews',
    type: 'app',
    buildInfo: { buildVersion: '0.1.0', buildName: 'reviews' },
    remoteEntry: { name: 'remoteEntry.js', path: '', type: 'module' },
    types: { path: '', name: '' },
    globalName: 'reviews',
    pluginVersion: '1.25.2',
    publicPath: 'auto',
  },
  shared: [
    {
      id: 'reviews:react',
      name: 'react',
      version: '19.3.1',
      singleton: true,
      requiredVersion: '^19.3.0',
      assets: {
        js: { async: ['assets/react-prebuild.js'], sync: [] },
        css: { async: [], sync: [] },
      },
    },
  ],
  remotes: [],
  exposes: [
    {
      id: 'reviews:blocks-v1',
      name: 'blocks-v1',
      path: './blocks-v1',
      assets: {
        js: { async: ['assets/load-share.js'], sync: ['assets/blocks-v1.js', 'assets/runtime.js'] },
        css: { async: [], sync: [] },
      },
    },
  ],
});
