import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The worker runs on an edge runtime, not on Node: it imports the cart domain and its own modules,
 * nothing else. Its `tsconfig.json` has no Node types, so `process` does not compile there; this
 * test covers what types do not see, an import of a `node:` module or of a package.
 */
const srcDir = import.meta.dirname;
const workerFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test'),
);

describe('edge worker boundaries', () => {
  it('finds the worker modules', () => {
    expect(workerFiles).toContain('worker.ts');
  });

  it.each(workerFiles)('%s imports only @afa/cart and its own modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => !specifier.startsWith('./') && specifier !== '@afa/cart');
    expect(
      offending,
      `Forgotten: the edge worker has web-platform globals and the cart domain only (${file})`,
    ).toEqual([]);
  });
});
