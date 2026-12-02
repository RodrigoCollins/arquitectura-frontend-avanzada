import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The registry core is library-agnostic: it may import only the Standard Schema TYPES and its
 * own modules. Schema libraries (zod, valibot) belong to the blocks and the tests.
 */
const srcDir = import.meta.dirname;
const coreFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test') && !name.includes('.test-d'),
);

/** `importsOf` names static, side-effect, dynamic (`import()`) and `require()` imports alike. */
describe('registry core boundaries', () => {
  it('finds the core modules', () => {
    expect(coreFiles).toContain('registry.ts');
  });

  it.each(coreFiles)('%s imports only relative modules and @standard-schema/spec types', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .filter(({ specifier }) => !specifier.startsWith('./'))
      .filter(({ specifier, typeOnly }) => !(specifier === '@standard-schema/spec' && typeOnly))
      .map(({ specifier }) => specifier);
    expect(
      offending,
      `Forgotten: the core depends only on "import type" from @standard-schema/spec. Move schema-library code to src/blocks/ or a test (${file}).`,
    ).toEqual([]);
  });
});
