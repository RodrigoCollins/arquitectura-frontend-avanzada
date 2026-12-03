import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { negotiate, readManifest, remoteBytes } from '@afa/federation';
import { afterAll, describe, expect, it } from 'vitest';
import { buildRemote } from '../../../tooling/remote-build';
import manifest from '../package.json' with { type: 'json' };

/** Pinned on purpose: the minified bytes a host loads for ./blocks-v1 when it shares every module. */
const BUDGET = 112 * 1024;

const built = await buildRemote(join(import.meta.dirname, '..'));
afterAll(() => built.remove());

/** The host this remote is built for: the versions it develops against, from its own manifest. */
const host = {
  react: { version: manifest.dependencies.react },
  'react/jsx-runtime': { version: manifest.dependencies.react },
  zod: { version: manifest.dependencies.zod },
};
const contract = { expose: './blocks-v1', singletons: ['react', 'react/jsx-runtime'] };

describe('the reviews remote, built', () => {
  const read = readManifest(built.manifest);

  it('writes an mf-manifest.json the host can read', () => {
    expect(read.ok ? null : read.error).toBeNull();
    expect(read.ok && read.value.name).toBe('reviews');
  });

  it('negotiates with its host: React from the host, no copy of its own', () => {
    if (!read.ok) return;
    const agreement = negotiate(read.value, host, contract);
    expect(agreement.ok ? agreement.value.ownCopies : agreement.error).toEqual([]);
  });

  it('loads no copy of React of its own: the host renders its elements', () => {
    if (!read.ok) return;
    const agreement = negotiate(read.value, host, contract);
    if (!agreement.ok) return;
    const withReact = remoteBytes(read.value, agreement.value, built.sizeOf).files.filter((file) =>
      readFileSync(join(built.dir, file), 'utf8').includes('react.transitional.element'),
    );
    expect(
      withReact,
      'a file the host loads defines React elements: React is bundled, not shared',
    ).toEqual([]);
  });

  it(`loads at most ${BUDGET} B into its host`, () => {
    if (!read.ok) return;
    const agreement = negotiate(read.value, host, contract);
    if (!agreement.ok) return;
    const bytes = remoteBytes(read.value, agreement.value, built.sizeOf);
    const files = bytes.files.map((file) => `${file} (${built.sizeOf(file)} B)`).join(', ');
    expect(bytes.loaded, `./blocks-v1 loads ${bytes.loaded} B: ${files}`).toBeLessThanOrEqual(
      BUDGET,
    );
  });
});
