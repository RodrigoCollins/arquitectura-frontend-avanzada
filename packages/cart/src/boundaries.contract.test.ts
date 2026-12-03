import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The cart core runs in every runtime of the repository, so it imports nothing outside itself and
 * names no global that only one runtime has. An adapter that needs one lives with its runtime.
 */
const srcDir = import.meta.dirname;
const coreFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test') && !name.includes('.test-d'),
);

/** Globals of one runtime: Node, the browser, a bundler. `crypto` and `fetch` too: a port asks. */
const RUNTIME_GLOBAL =
  /\b(?:process|window|self|document|localStorage|sessionStorage|navigator|globalThis|require|Buffer|fetch|crypto|performance|setTimeout|setInterval|queueMicrotask|structuredClone|Date\.now|new Date|Math\.random|import\()/g;
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g;

describe('cart core boundaries', () => {
  it('finds the core modules', () => {
    expect(coreFiles).toEqual(
      expect.arrayContaining(['cart.ts', 'ports.ts', 'pricing.ts', 'service.ts']),
    );
  });

  it.each(coreFiles)('%s imports only relative modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => !specifier.startsWith('./'));
    expect(
      offending,
      `Forgotten: the cart core imports nothing outside itself; an adapter goes with its runtime (${file})`,
    ).toEqual([]);
  });

  it.each(coreFiles)('%s names no global of one runtime', (file) => {
    const code = readFileSync(join(srcDir, file), 'utf8').replace(COMMENTS, '$1');
    expect(
      [...code.matchAll(RUNTIME_GLOBAL)].map((match) => match[0]),
      `Forgotten: the cart core runs in every runtime; ask for the capability through a port (${file})`,
    ).toEqual([]);
  });

  it('keeps vitest in the contract suites of testing/, out of the core', () => {
    const testing = join(srcDir, 'testing');
    for (const file of readdirSync(testing)) {
      const offending = importsOf(readFileSync(join(testing, file), 'utf8'))
        .map(({ specifier }) => specifier)
        .filter((specifier) => !specifier.startsWith('.') && specifier !== 'vitest');
      expect(offending, file).toEqual([]);
    }
  });
});
