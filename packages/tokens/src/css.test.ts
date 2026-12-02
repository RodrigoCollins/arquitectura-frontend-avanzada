import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { compiledFixture } from './__testing__/fixture.ts';
import type { Compiled } from './compile.ts';
import { type CssBlock, cssBlocks, printCss } from './css.ts';

const fixture = compiledFixture();

/**
 * A small model of the cascade over the blocks: a block applies when its brand and theme
 * conditions hold, and among those that apply, higher specificity wins, then later order. It is
 * how a browser reads the printed selectors (`printCss` is checked against them below).
 */
function effective(
  blocks: readonly CssBlock[],
  page: { brand?: string; theme?: string; prefers: 'light' | 'dark' },
): Map<string, string> {
  const applies = ({ when }: CssBlock) =>
    (when.brand === undefined || when.brand === page.brand) &&
    (when.theme === undefined ||
      (when.byPreference
        ? page.theme === undefined && page.prefers === when.theme
        : page.theme === when.theme));
  const specificity = ({ when }: CssBlock) =>
    1 + (when.brand === undefined ? 0 : 1) + (when.theme === undefined ? 0 : 1);
  const winners = blocks
    .map((block, index) => ({ block, index }))
    .filter(({ block }) => applies(block))
    .sort((a, b) => specificity(a.block) - specificity(b.block) || a.index - b.index);
  const result = new Map<string, string>();
  for (const { block } of winners)
    for (const [name, value] of block.declarations) result.set(name, value);
  return result;
}

/** What each custom property must hold in one brand and theme. */
const expectedIn = (compiled: Compiled, brand: string, theme: string) =>
  new Map(
    [...(compiled.values[brand]?.[theme]?.values() ?? [])].map((token) => [
      `--${token.path.replaceAll('.', '-')}`,
      token.reference === undefined ? token.css : `var(--${token.reference.replaceAll('.', '-')})`,
    ]),
  );

describe('cssBlocks', () => {
  const compiled = fixture;
  const blocks = cssBlocks(compiled);
  const expected = (brand: string, theme: string) => expectedIn(compiled, brand, theme);

  it('gives every brand and theme exactly its own values, by attribute', () => {
    for (const brand of compiled.brands) {
      for (const theme of compiled.themes) {
        for (const prefers of ['light', 'dark'] as const) {
          expect(effective(blocks, { brand, theme, prefers })).toEqual(expected(brand, theme));
        }
      }
    }
  });

  it('follows the colour scheme preference when no theme is set', () => {
    for (const brand of compiled.brands) {
      expect(effective(blocks, { brand, prefers: 'dark' })).toEqual(expected(brand, 'dark'));
      expect(effective(blocks, { brand, prefers: 'light' })).toEqual(expected(brand, 'light'));
    }
  });

  it('falls back to the default brand without a brand attribute', () => {
    expect(effective(blocks, { prefers: 'light' })).toEqual(expected('a', 'light'));
  });

  it('writes every token in the base block and only differences elsewhere', () => {
    expect(blocks[0]?.declarations).toHaveLength(compiled.tokens.length);
    for (const block of blocks.slice(1)) {
      expect(block.declarations.length).toBeLessThan(compiled.tokens.length);
    }
  });

  it('keeps an alias as var() of its target, so the reference survives in the browser', () => {
    expect(blocks[0]?.declarations).toContainEqual(['--color-ink', 'var(--palette-black)']);
  });
});

/** Any number of brands and themes, each token a literal drawn from a few values. */
const randomCompiled = fc
  .record({
    brands: fc.integer({ min: 1, max: 3 }),
    themes: fc.constantFrom(
      ['light'],
      ['light', 'dark'],
      ['light', 'dark', 'contrast'],
      ['dark', 'light'],
    ),
    tokens: fc.integer({ min: 1, max: 4 }),
  })
  .chain(({ brands, themes, tokens }) =>
    fc
      .array(fc.constantFrom('#000000', '#ffffff', '#ff0000'), {
        minLength: brands * themes.length * tokens,
        maxLength: brands * themes.length * tokens,
      })
      .map((picks): Compiled => {
        const brandNames = Array.from({ length: brands }, (_, i) => `b${i}`);
        const paths = Array.from({ length: tokens }, (_, i) => `t.${i}`);
        let next = 0;
        const values = Object.fromEntries(
          brandNames.map((brand) => [
            brand,
            Object.fromEntries(
              themes.map((theme) => [
                theme,
                new Map(
                  paths.map((path) => [
                    path,
                    {
                      path,
                      type: 'color',
                      css: picks[next++] as string,
                      description: undefined,
                      deprecated: false,
                    },
                  ]),
                ),
              ]),
            ),
          ]),
        );
        const tokenInfo = paths.map((path) => ({
          path,
          cssVar: `--${path.replace('.', '-')}`,
          key: path.replace('.', ''),
          type: 'color',
          description: undefined,
          deprecated: false,
        }));
        return { brands: brandNames, themes, tokens: tokenInfo, values };
      }),
  );

describe('cssBlocks (properties)', () => {
  it('gives every brand and theme its own values, whatever the values are', () => {
    fc.assert(
      fc.property(randomCompiled, (compiled) => {
        const blocks = cssBlocks(compiled);
        for (const brand of compiled.brands) {
          for (const theme of compiled.themes) {
            expect(effective(blocks, { brand, theme, prefers: 'light' })).toEqual(
              expectedIn(compiled, brand, theme),
            );
          }
          if (compiled.themes.includes('dark')) {
            expect(effective(blocks, { brand, prefers: 'dark' })).toEqual(
              expectedIn(compiled, brand, 'dark'),
            );
          }
          expect(effective(blocks, { brand, prefers: 'light' })).toEqual(
            expectedIn(
              compiled,
              brand,
              compiled.themes.includes('light') ? 'light' : (compiled.themes[0] as string),
            ),
          );
        }
      }),
    );
  });
});

describe('printCss', () => {
  it('prints one rule per block, the preference ones inside a media query', () => {
    expect(printCss(fixture, 'tokens.resolver.json')).toBe(`/*
 * Generated by @afa/tokens from tokens.resolver.json. Do not edit: run \`npm run tokens\`.
 * Brands: a (default), b. Themes: light (default), dark.
 */

:root {
  --palette-black: #000000;
  --palette-white: #ffffff;
  --palette-blue: #0000ff;
  /* deprecated: Use {color.ink}. */
  --palette-ink: var(--palette-black);
  --brand-select: var(--palette-blue);
  /* Text. */
  --color-ink: var(--palette-black);
  --color-canvas: var(--palette-white);
}

:root[data-theme="dark"] {
  --color-ink: var(--palette-white);
  --color-canvas: var(--palette-black);
}

@media (prefers-color-scheme: dark) {
  :root:not([data-theme]) {
    --color-ink: var(--palette-white);
    --color-canvas: var(--palette-black);
  }
}

:root[data-brand="b"] {
  --brand-select: var(--palette-black);
}
`);
  });
});
