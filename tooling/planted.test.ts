import { describe, expect, it } from 'vitest';
import { runPlanted } from './planted';

/**
 * Who tests the contract suites? Each `*.planted.test.ts` runs a suite against implementations
 * with one bug planted on purpose. The root run leaves them out; this test runs them in a child
 * Vitest and pins, for each planted bug, which tests of the suite fail. A suite edit that stops
 * catching one changes the list below.
 */
const run = await runPlanted();

describe('the contract suites, against planted bugs', () => {
  it('runs every planted file', () => {
    expect(run.files).toEqual([
      'packages/cart/src/testing/cart-repository.planted.test.ts',
      'packages/registry/src/testing/block-contract.planted.test.ts',
      'tooling/core-boundary-contract.planted.test.ts',
    ]);
  });

  it('coreBoundaryContract: a core with a package import, a global and a missing module fails all three', () => {
    expect(run.failedIn('the planted core boundaries')).toEqual([
      'finds the modules it guards',
      'imports only what it may',
      'names no global of one runtime',
    ]);
    expect(run.failedIn('the planted clean core boundaries')).toEqual([]);
  });

  it('CartRepository: each planted bug fails the test written for it', () => {
    expect(run.failing('CartRepository')).toEqual({
      'planted: keeps the last write, whatever its version': [
        'answers conflict for a version that is not the stored one, and keeps the stored cart',
      ],
      'planted: hands out the object it stores': [
        'keeps its own copy: changing a saved or a loaded object changes nothing stored',
      ],
      'planted: keeps carts in a plain object': [
        'answers null for a cart it never stored, also under an id an object would inherit',
      ],
      'planted: awaits between the version check and the write': [],
    });
  });

  it('blockContract: each planted bug fails the test written for it', () => {
    expect(run.failing('block')).toEqual({
      'planted-silent': ['describes itself for the model'],
      'planted-transform': [
        'resolves valid v1 props to the latest version, idempotently and as plain JSON',
      ],
      'planted-lenient': ['refuses invalid example 0 with invalid-props'],
    });
  });
});
