import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { filesUnder } from '../../../tooling/client-boundary';

/**
 * The port's owner checks every adapter of the repository, whatever runtime it belongs to: a
 * function that returns a `CartRepository` or a `PriceList` has a test file beside it that runs
 * the port's contract suite. The list is derived from the sources, never written by hand.
 */
const repo = resolve(import.meta.dirname, '../../..');
const roots = ['packages', 'apps'].flatMap((folder) =>
  readdirSync(join(repo, folder))
    .map((name) => join(repo, folder, name, 'src'))
    .filter((root) => existsSync(root)),
);

const SUITE = { CartRepository: 'cartRepositoryContract(', PriceList: 'priceListContract(' };
const ADAPTER = /:\s*(CartRepository|PriceList)\s*(?:\{|=>|=(?!=))/g;

interface Adapter {
  readonly file: string;
  readonly port: keyof typeof SUITE;
}

const adapters: Adapter[] = roots.flatMap((root) =>
  filesUnder(root).flatMap((file) =>
    [...readFileSync(file, 'utf8').matchAll(ADAPTER)].map((match) => ({
      file: relative(repo, file),
      port: match[1] as keyof typeof SUITE,
    })),
  ),
);

describe('cart adapters', () => {
  it('finds the adapters of every runtime', () => {
    expect(adapters.map(({ file }) => file)).toEqual(
      expect.arrayContaining([
        'packages/cart/src/memory-cart-repository.ts',
        'apps/web/src/cart/web-storage-cart-repository.ts',
        'apps/web/src/cart/catalog-price-list.ts',
        'apps/cart-api/src/kv-cart-repository.ts',
      ]),
    );
  });

  it('runs the contract of its port in the test file beside each adapter', () => {
    const missing = adapters
      .filter(({ file, port }) => {
        const test = join(repo, file.replace(/\.tsx?$/, '.test.ts'));
        return !existsSync(test) || !readFileSync(test, 'utf8').includes(SUITE[port]);
      })
      .map(({ file, port }) => `${file}: no ${SUITE[port]}...) in its .test.ts`);
    expect(
      missing,
      'Forgotten: step 1 of "Adding a cart adapter". Its test file runs the contract suite of its port from @afa/cart/testing',
    ).toEqual([]);
  });
});
