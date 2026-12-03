import { describe, expect, it } from 'vitest';
import { forgottenInDocs, headingsOf, isGuardFile, stepsOf } from './guard-inventory';

const AGENTS = `# AGENTS.md

## Adding a block

1. Create the folder.
   Forgotten: \`Forgotten: step 1 of "Adding a block"\`.
2. Write the test.
   Forgotten: the contract fails with
   \`Forgotten: step 3 of "Adding a block"\`.

## Rules

- No \`any\`.
`;

describe('isGuardFile', () => {
  it('knows a guard by its name', () => {
    expect(
      [
        'tooling/workspace.contract.test.ts',
        'apps/web/src/remotes/mf-runtime.characterization.test.ts',
        'packages/cart/src/testing/cart-repository.contract.ts',
        'packages/registry/src/testing/block-contract.ts',
        'tooling/core-boundary-contract.ts',
        'packages/cart/src/cart.test.ts',
        'packages/registry/src/testing/block-contract.test.ts',
        'packages/cart/src/contract.ts',
      ].filter(isGuardFile),
    ).toEqual([
      'tooling/workspace.contract.test.ts',
      'apps/web/src/remotes/mf-runtime.characterization.test.ts',
      'packages/cart/src/testing/cart-repository.contract.ts',
      'packages/registry/src/testing/block-contract.ts',
      'tooling/core-boundary-contract.ts',
    ]);
  });
});

describe('headingsOf and stepsOf', () => {
  it('reads the sections and how many steps each has', () => {
    expect(headingsOf(AGENTS)).toEqual(['Adding a block', 'Rules']);
    expect(stepsOf(AGENTS)).toEqual({ 'Adding a block': 2 });
  });
});

describe('forgottenInDocs', () => {
  it('reads each quoted message with the step that quotes it, also wrapped onto the next line', () => {
    expect(forgottenInDocs(AGENTS)).toEqual([
      { section: 'Adding a block', step: 1, inSection: 'Adding a block', inStep: 1 },
      { section: 'Adding a block', step: 3, inSection: 'Adding a block', inStep: 2 },
    ]);
  });
});
