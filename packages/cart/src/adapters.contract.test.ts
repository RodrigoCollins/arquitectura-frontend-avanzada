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

const SUITE = { CartRepository: 'cartRepositoryContract', PriceList: 'priceListContract' };
/**
 * How a module says it builds a port: a return type (`): CartRepository {`, `: PriceList =>`,
 * `Promise<CartRepository>`), a typed constant, or `implements`, `satisfies` and `as`. A
 * parameter typed with the port (`(carts: CartRepository)`) is a use, not an adapter.
 */
const ADAPTER =
  /:\s*(?:Promise<\s*)?(CartRepository|PriceList)\s*>?\s*(?:\{|=>|=(?!=))|\b(?:implements|satisfies|as)\s+(CartRepository|PriceList)\b/g;
const EXPORTED = /export\s+(?:async\s+)?(?:function|const|class)\s+(\w+)/g;

interface Adapter {
  readonly file: string;
  readonly port: keyof typeof SUITE;
  /** What the module exports: the contract must run on one of these, not on any factory. */
  readonly names: readonly string[];
}

const adapters: Adapter[] = roots.flatMap((root) =>
  filesUnder(root).flatMap((file) => {
    const source = readFileSync(file, 'utf8');
    const names = [...source.matchAll(EXPORTED)].map((match) => match[1] ?? '');
    const ports = new Set(
      [...source.matchAll(ADAPTER)].map((match) => (match[1] ?? match[2]) as keyof typeof SUITE),
    );
    return [...ports].map((port) => ({ file: relative(repo, file), port, names }));
  }),
);

/** The arguments of each call of `callee` in `source`, by balanced parentheses. */
function callsOf(source: string, callee: string): string[] {
  const calls: string[] = [];
  for (let start = source.indexOf(`${callee}(`); start !== -1; ) {
    let depth = 0;
    let end = start + callee.length;
    for (; end < source.length; end += 1) {
      if (source[end] === '(') depth += 1;
      if (source[end] === ')' && --depth === 0) break;
    }
    calls.push(source.slice(start + callee.length + 1, end));
    start = source.indexOf(`${callee}(`, end);
  }
  return calls;
}

/** True when the adapter's test runs its port's suite on a factory the adapter exports. */
function runsItsContract({ file, port, names }: Adapter): boolean {
  const test = join(repo, file.replace(/\.tsx?$/, '.test.ts'));
  if (!existsSync(test)) return false;
  const calls = callsOf(readFileSync(test, 'utf8'), SUITE[port]);
  return calls.some((args) => names.some((name) => new RegExp(`\\b${name}\\(`).test(args)));
}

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
      .filter((adapter) => !runsItsContract(adapter))
      .map(({ file, port }) => `${file}: no ${SUITE[port]}(…) on its own factory in its .test.ts`);
    expect(
      missing,
      'Forgotten: step 1 of "Adding a cart adapter". Its test file runs the contract suite of its port from @afa/cart/testing',
    ).toEqual([]);
  });
});
