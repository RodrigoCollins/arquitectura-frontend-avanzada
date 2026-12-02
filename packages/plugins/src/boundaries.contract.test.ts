import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The plugin core is framework-free: no React, no Next.js, no package at all. The host brings the
 * renderer and declares its slots by augmentation, so this package never names them.
 */
const srcDir = import.meta.dirname;
const coreFiles = readdirSync(srcDir).filter(
  (name) => name.endsWith('.ts') && !name.includes('.test') && !name.includes('.test-d'),
);

describe('plugin core boundaries', () => {
  it('finds the core modules', () => {
    expect(coreFiles).toContain('define-plugin.ts');
  });

  it.each(coreFiles)('%s imports only relative modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => !specifier.startsWith('./'));
    expect(
      offending,
      `Forgotten: the plugin core imports nothing outside itself; the host owns the renderer (${file}).`,
    ).toEqual([]);
  });
});
