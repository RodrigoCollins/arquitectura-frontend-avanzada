import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';
import { HOST_VERSIONS, hostShared } from './host-shared';

const require = createRequire(import.meta.url);
const installed = (name: string): string =>
  JSON.parse(readFileSync(require.resolve(`${name}/package.json`), 'utf8')).version;

describe('the modules the host shares', () => {
  it('announce the versions installed: a remote negotiates against what really runs', () => {
    expect(HOST_VERSIONS).toEqual({ react: installed('react'), zod: installed('zod') });
  });

  it('share React, its JSX runtime and zod, nothing else', () => {
    expect(Object.keys(hostShared).sort()).toEqual(['react', 'react/jsx-runtime', 'zod']);
  });
});
