import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The codec runs wherever a URL is read: a Server Component, a client island, an edge worker, a
 * script that checks links. So it imports nothing outside itself and names no global of one
 * runtime: the URL comes in as a string, and the adapter that reads the address bar lives in the
 * app that has one.
 */
const srcDir = import.meta.dirname;
const coreFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test') && !name.includes('.test-d'),
);

const RUNTIME_GLOBAL =
  /\b(?:process|window|self|document|location|history|navigation|navigator|globalThis|require|Buffer|fetch|crypto|URLSearchParams|new URL|URL\.|setTimeout|Date\.now|new Date|Math\.random|import\()/g;
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g;

describe('url-state core boundaries', () => {
  it('finds the core modules', () => {
    expect(coreFiles).toEqual(
      expect.arrayContaining(['codec.ts', 'errors.ts', 'kinds.ts', 'version.ts']),
    );
  });

  it.each(coreFiles)('%s imports only relative modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => !specifier.startsWith('./'));
    expect(offending, `Forgotten: the URL codec imports nothing outside itself (${file})`).toEqual(
      [],
    );
  });

  it.each(coreFiles)('%s names no global of one runtime', (file) => {
    const code = readFileSync(join(srcDir, file), 'utf8').replace(COMMENTS, '$1');
    expect(
      [...code.matchAll(RUNTIME_GLOBAL)].map((match) => match[0]),
      `Forgotten: the codec reads a string; the address bar is an adapter of the app (${file})`,
    ).toEqual([]);
  });

  it.skipIf(!existsSync(join(srcDir, 'testing')))(
    'keeps vitest and fast-check in testing/, out of the core',
    () => {
      const testing = join(srcDir, 'testing');
      for (const file of readdirSync(testing)) {
        const offending = importsOf(readFileSync(join(testing, file), 'utf8'))
          .map(({ specifier }) => specifier)
          .filter(
            (specifier) =>
              !specifier.startsWith('.') && !['vitest', 'fast-check'].includes(specifier),
          );
        expect(offending, file).toEqual([]);
      }
    },
  );
});
