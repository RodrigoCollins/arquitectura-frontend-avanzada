import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The compiler is pure: it reads token trees and returns text. Only the two modules that touch
 * the disk, `build.ts` and `cli.ts`, may import from Node.
 */
const srcDir = import.meta.dirname;
const DISK = new Set(['build.ts', 'cli.ts']);
const pure = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test') && !DISK.has(name),
);

describe('token compiler boundaries', () => {
  it('finds the compiler modules', () => {
    expect(pure).toContain('compile.ts');
  });

  it.each(pure)('%s imports only relative modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => !specifier.startsWith('./') && !specifier.startsWith('../generated/'));
    expect(offending, `Forgotten: the compiler reads no disk and no package (${file})`).toEqual([]);
  });
});
