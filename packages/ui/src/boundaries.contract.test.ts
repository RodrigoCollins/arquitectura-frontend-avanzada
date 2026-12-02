import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { importsOf } from '../../../tooling/client-boundary';

/**
 * The design system's components depend on React and on the platform, nothing else: no
 * positioning library, no app module. That is what makes them a public API the app can upgrade.
 */
const srcDir = import.meta.dirname;
const components = readdirSync(srcDir).filter(
  (name) => /\.tsx?$/.test(name) && !name.includes('.test'),
);

describe('ui boundaries', () => {
  it('finds the components', () => {
    expect(components).toContain('popover.tsx');
  });

  it.each(components)('%s imports only react and relative modules', (file) => {
    const offending = importsOf(readFileSync(join(srcDir, file), 'utf8'))
      .map(({ specifier }) => specifier)
      .filter((specifier) => specifier !== 'react' && !specifier.startsWith('./'));
    expect(offending, `Forgotten: a component of @afa/ui imports only react (${file})`).toEqual([]);
  });

  it('ships no client island: every component renders on the server', () => {
    const islands = components.filter((file) =>
      /^\s*['"]use client['"]/.test(readFileSync(join(srcDir, file), 'utf8')),
    );
    expect(islands).toEqual([]);
  });
});
