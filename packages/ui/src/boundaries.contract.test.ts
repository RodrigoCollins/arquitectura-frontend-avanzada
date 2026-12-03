import { describe, expect, it } from 'vitest';
import { coreFilesOf } from '../../../tooling/core-boundary';
import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The design system's components depend on React and on the platform, nothing else: no
 * positioning library, no app module. That is what makes them a public API the app can upgrade.
 */
const rule = {
  name: 'the ui components',
  srcDir: import.meta.dirname,
  why: 'a component of @afa/ui imports only react',
  mayImport: ({ specifier }: { specifier: string }) => specifier === 'react',
};

coreBoundaryContract(rule, ['popover.tsx']);

describe('ui components', () => {
  it('ships no client island: every component renders on the server', () => {
    const islands = coreFilesOf(rule)
      .filter(({ source }) => /^\s*['"]use client['"]/.test(source))
      .map(({ path }) => path);
    expect(islands).toEqual([]);
  });
});
