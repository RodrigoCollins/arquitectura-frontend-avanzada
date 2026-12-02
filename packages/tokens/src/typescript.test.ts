import { describe, expect, it } from 'vitest';
import { compiledFixture } from './__testing__/fixture.ts';
import { printTypeScript } from './typescript.ts';

describe('printTypeScript', () => {
  const source = printTypeScript(compiledFixture(), 'tokens.resolver.json');

  it('lists the brands and themes as literal types', () => {
    expect(source).toContain("export const brands = ['a', 'b'] as const;");
    expect(source).toContain("export const themes = ['light', 'dark'] as const;");
  });

  it('documents each token on its key, and marks a deprecated one @deprecated', () => {
    expect(source).toContain(
      ['  /** `--color-ink` (color): Text. */', '  readonly colorInk: string;'].join('\n'),
    );
    expect(source).toContain(
      [
        '  /**',
        '   * `--palette-ink` (color).',
        '   * @deprecated Use {color.ink}.',
        '   */',
        '  readonly paletteInk: string;',
      ].join('\n'),
    );
  });

  it('maps each key to var() of its custom property', () => {
    expect(source).toContain("  colorInk: 'var(--color-ink)',");
  });

  it('holds the resolved value of every token in every brand and theme', () => {
    expect(source).toContain("    dark: {\n      paletteBlack: '#000000',");
    expect(source).toMatch(/ {2}b: \{\n {4}light: \{[^}]*brandSelect: '#000000'/);
  });

  it('is a module a TypeScript program can import: it exports what the app reads', () => {
    for (const name of [
      'brands',
      'Brand',
      'themes',
      'Theme',
      'Tokens',
      'TokenName',
      'cssVars',
      'values',
    ]) {
      expect(source).toMatch(new RegExp(`export (const|type|interface) ${name}\\b`));
    }
  });
});
