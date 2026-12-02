import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { brands, themes, values } from '../generated/tokens.ts';
import { buildTokens, GENERATED } from './build.ts';
import { contrastRatio } from './contrast.ts';
import { CONTRAST_PAIRS } from './contrast-pairs.ts';
import { deprecationsOf } from './deprecation.ts';
import { formatIssue } from './issues.ts';

const built = buildTokens();

describe('the token source', () => {
  it('compiles without issues', () => {
    expect(
      built.ok ? [] : built.issues.map(formatIssue),
      'Forgotten: the DTCG sources in packages/tokens/tokens must compile (AGENTS.md, "Adding a token")',
    ).toEqual([]);
  });

  it('is what generated/ holds: the committed outputs are up to date', () => {
    if (!built.ok) return;
    const message =
      'Forgotten: run `npm run tokens` after editing packages/tokens/tokens, and commit generated/ (AGENTS.md, "Adding a token")';
    expect(readFileSync(GENERATED.css, 'utf8'), message).toBe(built.css);
    expect(readFileSync(GENERATED.ts, 'utf8'), message).toBe(built.ts);
  });

  it('gives every semantic token a value in every brand and theme', () => {
    if (!built.ok) return;
    const semantic = built.compiled.tokens.filter(({ path }) => path.startsWith('color.'));
    expect(semantic.length).toBeGreaterThan(0);
    for (const brand of built.compiled.brands) {
      for (const theme of built.compiled.themes) {
        const resolved = built.compiled.values[brand]?.[theme];
        const missing = semantic.filter(({ path }) => resolved?.get(path) === undefined);
        expect(
          missing.map(({ path }) => path),
          `${brand}/${theme}`,
        ).toEqual([]);
      }
    }
  });

  it('names a replacement for every deprecated token, so the codemod can migrate it', () => {
    if (!built.ok) return;
    const without = deprecationsOf(built.compiled).filter(({ replacement }) => !replacement);
    expect(
      without.map(({ path }) => path),
      'Forgotten: a $deprecated explanation names its replacement first, as {group.token} (AGENTS.md, "Deprecating a token")',
    ).toEqual([]);
  });
});

describe('contrast (WCAG 2.2 AA)', () => {
  const cases = brands.flatMap((brand) =>
    themes.flatMap((theme) =>
      CONTRAST_PAIRS.map(([foreground, background, minimum]) => ({
        brand,
        theme,
        foreground,
        background,
        minimum,
      })),
    ),
  );

  it.each(cases)(
    '$brand/$theme: $foreground on $background reaches $minimum',
    ({ brand, theme, foreground, background, minimum }) => {
      const tokens = values[brand][theme];
      expect(contrastRatio(tokens[foreground], tokens[background])).toBeGreaterThanOrEqual(minimum);
    },
  );
});
