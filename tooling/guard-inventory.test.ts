import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  forgottenInDocs,
  forgottenInTests,
  guardFilesUnder,
  headingsOf,
  isGuardFile,
  sectionReferencesIn,
  skippedTests,
  sourcesUnder,
} from './guard-inventory';

/** A small repository with guards planted in it, some where the walk must not look. */
const planted = join(import.meta.dirname, '__fixtures__', 'guards');

/** Markdown lives in files: a "Forgotten: step" string in this test would be read as a message. */
const AGENTS = readFileSync(join(planted, 'AGENTS.md'), 'utf8');
const STEPS = readFileSync(join(planted, 'steps.md'), 'utf8');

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

describe('headingsOf', () => {
  it('reads the sections', () => {
    expect(headingsOf(AGENTS)).toEqual(['Adding a block', 'Rules']);
  });

  it('reads a heading only at the start of a line, without its trailing spaces', () => {
    expect(headingsOf('## Rules  \nSee ## Not a heading\n### Deeper')).toEqual(['Rules']);
  });
});

describe('the walk over a planted repository', () => {
  it('reads packages, apps and tooling, sorted, and never generated code or fixtures', () => {
    expect(sourcesUnder(planted)).toEqual([
      'apps/web/src/routes.characterization.test.ts',
      'packages/cart/src/__testing__/stock.contract.ts',
      'packages/cart/src/cart.contract.test.ts',
      'packages/cart/src/cart.ts',
      'packages/cart/src/testing/repository.contract.ts',
      'packages/cart/src/testing/suites/order.contract.ts',
      'packages/cart/src/views.test.ts',
      'tooling/layers-contract.ts',
    ]);
  });

  it('finds the guards among them: by name, in any folder of test support, or by the message they write', () => {
    expect(guardFilesUnder(planted)).toEqual([
      'apps/web/src/routes.characterization.test.ts',
      'packages/cart/src/__testing__/stock.contract.ts',
      'packages/cart/src/cart.contract.test.ts',
      'packages/cart/src/testing/repository.contract.ts',
      'packages/cart/src/testing/suites/order.contract.ts',
      'packages/cart/src/views.test.ts',
      'tooling/layers-contract.ts',
    ]);
  });

  it('names each skipped test of a guard, with its line', () => {
    expect(skippedTests(planted, guardFilesUnder(planted))).toEqual([
      'apps/web/src/routes.characterization.test.ts:3 describe.skipIf',
      'packages/cart/src/cart.contract.test.ts:5 it.skip',
      'packages/cart/src/cart.contract.test.ts:6 it.todo',
      'packages/cart/src/cart.contract.test.ts:10 it.concurrent.skip',
      'packages/cart/src/cart.contract.test.ts:12 it.fails',
    ]);
  });

  it('reads every section of AGENTS.md a message points to', () => {
    expect(sectionReferencesIn(planted)).toEqual([
      { file: 'tooling/layers-contract.ts', section: 'Layers' },
    ]);
  });

  it('reads every "Forgotten: step" message, a step of two digits too', () => {
    expect(forgottenInTests(planted)).toEqual([
      {
        file: 'packages/cart/src/testing/repository.contract.ts',
        section: 'Adding a thing',
        step: 12,
      },
      { file: 'packages/cart/src/views.test.ts', section: 'Adding a view', step: 6 },
      { file: 'tooling/layers-contract.ts', section: 'Adding a layer', step: 2 },
    ]);
  });
});

describe('forgottenInDocs', () => {
  it('reads a step of two digits, and no step in the middle of a line', () => {
    expect(forgottenInDocs(STEPS)).toEqual([
      { section: 'Before', step: 1, inSection: '', inStep: 0 },
      { section: 'Adding a thing', step: 12, inSection: 'Adding a thing', inStep: 0 },
      { section: 'Adding a thing', step: 12, inSection: 'Adding a thing', inStep: 12 },
      { section: 'Adding a thing', step: 9, inSection: 'Adding a thing', inStep: 0 },
    ]);
  });

  it('reads each quoted message with the step that quotes it, also wrapped onto the next line', () => {
    expect(forgottenInDocs(AGENTS)).toEqual([
      { section: 'Adding a block', step: 1, inSection: 'Adding a block', inStep: 1 },
      { section: 'Adding a block', step: 3, inSection: 'Adding a block', inStep: 2 },
    ]);
  });
});
