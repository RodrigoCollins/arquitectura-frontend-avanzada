import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The server function core is framework-free: no Next.js, no React, no schema library. A host
 * brings the session and the transport ('use server' in Next.js, a route in another framework),
 * so the same contract holds wherever the function is exposed.
 */
const srcDir = import.meta.dirname;
const coreFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test') && !name.includes('.test-d'),
);

describe('server function core boundaries', () => {
  it('finds the core modules', () => {
    expect(coreFiles).toContain('define-server-function.ts');
  });

  it.each(coreFiles)('%s imports only relative modules and @standard-schema/spec types', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .filter(({ specifier }) => !specifier.startsWith('./'))
      .filter(({ specifier, typeOnly }) => !(specifier === '@standard-schema/spec' && typeOnly))
      .map(({ specifier }) => specifier);
    expect(
      offending,
      `Forgotten: the server function core imports only "import type" from @standard-schema/spec and itself; the host owns the framework (${file})`,
    ).toEqual([]);
  });
});
