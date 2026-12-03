import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The host's side of federation is data in, data out: it reads a manifest and decides. It imports
 * nothing, not even the Module Federation runtime, which only the host's composition root loads.
 */
const srcDir = import.meta.dirname;
const coreFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test'),
);

describe('federation core boundaries', () => {
  it('finds the core modules', () => {
    expect(coreFiles).toContain('negotiate.ts');
  });

  it.each(coreFiles)('%s imports only relative modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => !specifier.startsWith('./'));
    expect(
      offending,
      `Forgotten: @afa/federation imports only its own modules; loading a remote is the host's job (${file})`,
    ).toEqual([]);
  });
});
