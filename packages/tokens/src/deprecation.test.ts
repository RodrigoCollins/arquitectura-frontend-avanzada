import { describe, expect, it } from 'vitest';
import { compiledFixture } from './__testing__/fixture.ts';
import { deprecationsOf, findDeprecatedUses, migrate } from './deprecation.ts';

const deprecations = deprecationsOf(compiledFixture());

describe('deprecationsOf', () => {
  it('lists each deprecated token with the replacement its $deprecated names first', () => {
    expect(deprecations).toEqual([
      {
        path: 'palette.ink',
        cssVar: '--palette-ink',
        key: 'paletteInk',
        message: 'Use {color.ink}.',
        replacement: { path: 'color.ink', cssVar: '--color-ink', key: 'colorInk' },
      },
    ]);
  });
});

describe('findDeprecatedUses', () => {
  it('finds the custom property, the TypeScript key and a DTCG reference, with their line', () => {
    const text = [
      '.a { color: var(--palette-ink); }',
      'const ink = cssVars.paletteInk;',
      '{ "$value": "{palette.ink}" }',
    ].join('\n');
    expect(findDeprecatedUses(text, deprecations)).toEqual([
      { line: 1, path: 'palette.ink', found: '--palette-ink' },
      { line: 2, path: 'palette.ink', found: '.paletteInk' },
      { line: 3, path: 'palette.ink', found: '{palette.ink}' },
    ]);
  });

  it('does not match a longer name that starts the same', () => {
    const text = '.a { color: var(--palette-ink-2); } x.paletteInkLight; {palette.ink.2}';
    expect(findDeprecatedUses(text, deprecations)).toEqual([]);
  });
});

describe('migrate (the codemod)', () => {
  it('rewrites every use to the replacement and counts them', () => {
    const text = '.a { color: var(--palette-ink); border-color: var(--palette-ink) }\nv.paletteInk';
    expect(migrate(text, deprecations)).toEqual({
      text: '.a { color: var(--color-ink); border-color: var(--color-ink) }\nv.colorInk',
      replaced: 3,
    });
  });

  it('leaves text without deprecated names as it is, and is idempotent', () => {
    const text = '.a { color: var(--palette-ink-2); }';
    expect(migrate(text, deprecations)).toEqual({ text, replaced: 0 });
    const once = migrate('var(--palette-ink)', deprecations).text;
    expect(migrate(once, deprecations)).toEqual({ text: once, replaced: 0 });
  });

  it('cannot migrate a token whose deprecation names no replacement: it only finds it', () => {
    const [ink] = deprecations;
    const bare = [{ ...ink, message: undefined, replacement: undefined }] as typeof deprecations;
    expect(migrate('var(--palette-ink)', bare)).toEqual({
      text: 'var(--palette-ink)',
      replaced: 0,
    });
    expect(findDeprecatedUses('var(--palette-ink)', bare)).toHaveLength(1);
  });
});
