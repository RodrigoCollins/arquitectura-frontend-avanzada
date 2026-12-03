import { describe, expect, it } from 'vitest';
import { manifestFixture } from './__testing__/manifest';
import { type FederationManifest, readManifest } from './manifest';
import { type HostShared, negotiate, type RemoteContract } from './negotiate';

const host: HostShared = {
  react: { version: '19.3.1' },
  'react/jsx-runtime': { version: '19.3.1' },
  zod: { version: '4.6.7' },
};

const contract: RemoteContract = {
  expose: './blocks-v1',
  singletons: ['react', 'react/jsx-runtime'],
};

type Shared = FederationManifest['shared'][number];
const declared = (name: string, changes: Partial<Shared> = {}): Shared => ({
  name,
  version: '19.3.1',
  singleton: true,
  requiredVersion: '^19.3.0',
  assets: [`assets/${name}.js`],
  ...changes,
});

const manifestWith = (changes: Partial<FederationManifest>): FederationManifest => {
  const read = readManifest(manifestFixture());
  if (!read.ok) throw new Error(read.error);
  return {
    ...read.value,
    shared: [
      declared('react'),
      declared('react/jsx-runtime'),
      declared('zod', { version: '4.6.7', singleton: false, requiredVersion: '^4.6.0' }),
    ],
    ...changes,
  };
};

describe('negotiate', () => {
  it('agrees when the host provides every module the remote shares, in its range', () => {
    expect(negotiate(manifestWith({}), host, contract)).toEqual({
      ok: true,
      value: {
        entry: 'remoteEntry.js',
        expose: './blocks-v1',
        fromHost: ['react', 'react/jsx-runtime', 'zod'],
        ownCopies: [],
      },
    });
  });

  it('lets a remote keep its own copy of a module that is not a singleton', () => {
    const manifest = manifestWith({
      shared: [
        declared('react'),
        declared('react/jsx-runtime'),
        declared('zod', { version: '3.25.0', singleton: false, requiredVersion: '^3.25.0' }),
      ],
    });
    const result = negotiate(manifest, host, contract);
    expect(result.ok && result.value.ownCopies).toEqual(['zod']);
    expect(result.ok && result.value.fromHost).toEqual(['react', 'react/jsx-runtime']);
  });

  it.each([
    [
      'an entry that is not an ES module',
      { remoteEntry: { file: 'remoteEntry.js', type: 'var' } },
      'ENTRY_TYPE',
    ],
    [
      'no expose of the contract',
      { exposes: [{ path: './blocks', assets: [] }] },
      'MISSING_EXPOSE',
    ],
    [
      'a singleton it bundles instead of sharing',
      { shared: [declared('react/jsx-runtime')] },
      'NOT_SHARED',
    ],
    [
      'a singleton it shares as a copy',
      { shared: [declared('react', { singleton: false }), declared('react/jsx-runtime')] },
      'NOT_SINGLETON',
    ],
    [
      'a singleton range the host is outside of',
      {
        shared: [declared('react', { requiredVersion: '^20.0.0' }), declared('react/jsx-runtime')],
      },
      'VERSION_MISMATCH',
    ],
    [
      'a singleton the host does not provide',
      { shared: [declared('react'), declared('react/jsx-runtime'), declared('react-dom')] },
      'NOT_PROVIDED',
    ],
    [
      'a range the host cannot read',
      { shared: [declared('react', { requiredVersion: '>=19' }), declared('react/jsx-runtime')] },
      'UNSUPPORTED_RANGE',
    ],
  ])('refuses a remote with %s, before any of its code runs', (_, changes, code) => {
    const result = negotiate(manifestWith(changes as Partial<FederationManifest>), host, contract);
    expect(result.ok).toBe(false);
    expect(result.ok ? [] : result.error.map((issue) => issue.code)).toContain(code);
  });

  it('reads the host by its own keys: a module named constructor is not Object', () => {
    const manifest = manifestWith({
      shared: [
        declared('react'),
        declared('react/jsx-runtime'),
        declared('constructor', { singleton: false, version: '1.0.0', requiredVersion: '^1.0.0' }),
      ],
    });
    const result = negotiate(manifest, host, contract);
    expect(result.ok && result.value.ownCopies).toEqual(['constructor']);
  });

  it('lists every issue, so one release fixes them all', () => {
    const manifest = manifestWith({
      exposes: [],
      shared: [declared('react', { requiredVersion: '^18.0.0' })],
    });
    const result = negotiate(manifest, host, contract);
    expect(result.ok ? [] : result.error).toEqual([
      {
        code: 'MISSING_EXPOSE',
        name: './blocks-v1',
        detail: 'the remote exposes no ./blocks-v1 (it exposes none)',
      },
      {
        code: 'VERSION_MISMATCH',
        name: 'react',
        detail: 'the remote needs react ^18.0.0; the host provides 19.3.1',
      },
      {
        code: 'NOT_SHARED',
        name: 'react/jsx-runtime',
        detail: 'the remote bundles its own react/jsx-runtime: a singleton comes from the host',
      },
    ]);
  });
});
