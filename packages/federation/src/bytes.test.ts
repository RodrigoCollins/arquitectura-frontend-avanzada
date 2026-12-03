import { describe, expect, it } from 'vitest';
import { remoteBytes } from './bytes';
import type { FederationManifest } from './manifest';

const manifest: FederationManifest = {
  name: 'reviews',
  version: '0.1.0',
  remoteEntry: { file: 'remoteEntry.js', type: 'module' },
  shared: [
    {
      name: 'react',
      version: '19.3.1',
      singleton: true,
      requiredVersion: '^19.3.0',
      assets: ['assets/react.js'],
    },
    {
      name: 'zod',
      version: '4.6.7',
      singleton: false,
      requiredVersion: '^4.6.0',
      assets: ['assets/zod.js'],
    },
  ],
  exposes: [
    { path: './blocks-v1', assets: ['assets/blocks.js', 'assets/runtime.js', 'assets/runtime.js'] },
  ],
};

const sizes: Record<string, number> = {
  'remoteEntry.js': 20,
  'assets/blocks.js': 5,
  'assets/runtime.js': 60,
  'assets/react.js': 9,
  'assets/zod.js': 390,
};

describe('remoteBytes', () => {
  it('counts what the host loads: the entry, the expose, and the copies it did not share', () => {
    const agreement = {
      entry: 'remoteEntry.js',
      expose: './blocks-v1',
      fromHost: ['react', 'zod'],
      ownCopies: [],
    };
    expect(remoteBytes(manifest, agreement, (file) => sizes[file] ?? 0)).toEqual({
      loaded: 85,
      files: ['remoteEntry.js', 'assets/blocks.js', 'assets/runtime.js'],
      notLoaded: { react: 9, zod: 390 },
    });
  });

  it('adds a copy the remote keeps to what the host loads', () => {
    const agreement = {
      entry: 'remoteEntry.js',
      expose: './blocks-v1',
      fromHost: ['react'],
      ownCopies: ['zod'],
    };
    const bytes = remoteBytes(manifest, agreement, (file) => sizes[file] ?? 0);
    expect(bytes.loaded).toBe(475);
    expect(bytes.notLoaded).toEqual({ react: 9 });
  });
});
