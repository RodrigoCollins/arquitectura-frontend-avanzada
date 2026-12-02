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

  it('finds the key read with brackets and in a destructuring pattern', () => {
    const text = [
      "const a = cssVars['paletteInk'];",
      'const b = cssVars["paletteInk"];',
      'const { paletteInk } = cssVars;',
      'const { paletteInk: ink, colorInk } = cssVars;',
    ].join('\n');
    expect(findDeprecatedUses(text, deprecations).map(({ line, found }) => [line, found])).toEqual([
      [1, "['paletteInk']"],
      [2, '["paletteInk"]'],
      [3, 'paletteInk'],
      [4, 'paletteInk'],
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

  it('rewrites bracket access and destructuring, keeping the local name of a shorthand', () => {
    const text = [
      "const a = cssVars['paletteInk'] + cssVars[`paletteInk`];",
      'const { paletteInk } = cssVars;',
      'const {\n  colorInk,\n  paletteInk: ink,\n  paletteInk = fallback,\n} = cssVars;',
    ].join('\n');
    const migrated = migrate(text, deprecations);
    expect(migrated).toEqual({
      text: [
        "const a = cssVars['colorInk'] + cssVars[`colorInk`];",
        'const { colorInk: paletteInk } = cssVars;',
        'const {\n  colorInk,\n  colorInk: ink,\n  colorInk: paletteInk = fallback,\n} = cssVars;',
      ].join('\n'),
      replaced: 5,
    });
    expect(migrate(migrated.text, deprecations)).toEqual({ text: migrated.text, replaced: 0 });
  });

  it('leaves a longer key, a value position and a string as they are', () => {
    const text = "cssVars['paletteInk2']; ({ ink: paletteInk }); const s = 'paletteInk';";
    expect(migrate(text, deprecations)).toEqual({ text, replaced: 0 });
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
