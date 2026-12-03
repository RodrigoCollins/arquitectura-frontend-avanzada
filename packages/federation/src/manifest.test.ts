import { describe, expect, it } from 'vitest';
import { manifestFixture } from './__testing__/manifest';
import { MAX_MANIFEST_ENTRIES, readManifest } from './manifest';

type Manifest = ReturnType<typeof manifestFixture>;
const first = <T>(items: readonly T[]): T => {
  const [item] = items;
  if (item === undefined) throw new Error('the fixture has one entry');
  return item;
};
const shared = (manifest: Manifest) => first(manifest.shared);
const expose = (manifest: Manifest) => first(manifest.exposes);

describe('readManifest', () => {
  it('reads what the host needs from an mf-manifest.json', () => {
    expect(readManifest(manifestFixture())).toEqual({
      ok: true,
      value: {
        name: 'reviews',
        version: '0.1.0',
        remoteEntry: { file: 'remoteEntry.js', type: 'module' },
        shared: [
          {
            name: 'react',
            version: '19.3.1',
            singleton: true,
            requiredVersion: '^19.3.0',
            assets: ['assets/react-prebuild.js'],
          },
        ],
        exposes: [
          {
            path: './blocks-v1',
            assets: ['assets/blocks-v1.js', 'assets/runtime.js', 'assets/load-share.js'],
          },
        ],
      },
    });
  });

  it('keeps its own frozen copy', () => {
    const raw = manifestFixture();
    const result = readManifest(raw);
    shared(raw).requiredVersion = '^20.0.0';
    expect(result.ok && result.value.shared[0]?.requiredVersion).toBe('^19.3.0');
    expect(result.ok && Object.isFrozen(result.value.shared[0])).toBe(true);
  });

  const broken = (change: (manifest: ReturnType<typeof manifestFixture>) => void) => {
    const manifest = manifestFixture();
    change(manifest);
    return manifest;
  };

  it('never throws, even for a value whose prototype trap throws', () => {
    const hostile = new Proxy(
      {},
      {
        getPrototypeOf() {
          throw new Error('trap');
        },
      },
    );
    const raw = Object.defineProperty(manifestFixture(), 'shared', {
      get() {
        throw hostile;
      },
    });
    expect(readManifest(raw)).toEqual({ ok: false, error: 'reading manifest.shared threw' });
  });

  it.each([
    ['not an object', () => 'remoteEntry.js', 'not an object'],
    [
      'a name that is not kebab-case',
      () =>
        broken((m) => {
          m.name = 'Reviews';
        }),
      'name',
    ],
    [
      'no remote entry',
      () =>
        broken((m) => {
          m.metaData.remoteEntry = undefined as never;
        }),
      'remoteEntry',
    ],
    [
      'an entry in a folder',
      () =>
        broken((m) => {
          m.metaData.remoteEntry.path = 'cdn';
        }),
      'remoteEntry',
    ],
    [
      'shared that is not an array',
      () =>
        broken((m) => {
          m.shared = {} as never;
        }),
      'shared',
    ],
    [
      'a shared module without a version',
      () =>
        broken((m) => {
          shared(m).version = 19 as never;
        }),
      'shared 0',
    ],
    [
      'an asset on another origin',
      () =>
        broken((m) => {
          expose(m).assets.js.sync.push('https://cdn.example/x.js');
        }),
      'asset',
    ],
    [
      'an asset outside the remote',
      () =>
        broken((m) => {
          shared(m).assets.js.async.push('../web/x.js');
        }),
      'asset',
    ],
    [
      'an absolute asset path',
      () =>
        broken((m) => {
          expose(m).assets.js.async.push('/x.js');
        }),
      'asset',
    ],
    [
      'an entry in a folder of its own',
      () =>
        broken((m) => {
          m.metaData.remoteEntry.name = 'sub/remoteEntry.js';
        }),
      'remoteEntry',
    ],
    [
      'too many shared modules',
      () =>
        broken((m) => {
          m.shared = Array.from({ length: MAX_MANIFEST_ENTRIES + 1 }, () => shared(m));
        }),
      'shared',
    ],
    [
      'a getter that throws',
      () =>
        broken((m) => {
          Object.defineProperty(m, 'shared', {
            get() {
              throw new Error('token=abc');
            },
          });
        }),
      'reading manifest.shared threw',
    ],
  ])('refuses a manifest with %s', (_, make, detail) => {
    const result = readManifest(make());
    expect(result.ok).toBe(false);
    expect(result.ok ? '' : result.error).toContain(detail);
  });
});
