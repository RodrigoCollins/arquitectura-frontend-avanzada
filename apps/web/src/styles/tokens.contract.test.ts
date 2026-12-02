import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { cssVars } from '@afa/tokens';
import { describe, expect, it } from 'vitest';

const globals = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');
const layout = readFileSync(join(import.meta.dirname, '..', 'app', 'layout.tsx'), 'utf8');

const tokenNames = new Set(Object.values(cssVars).map((value) => value.slice(4, -1)));
/** Custom properties `globals.css` declares itself: compositions of tokens (`--rule`). */
const declaredHere = new Set(
  [...globals.matchAll(/(--[\w-]+)\s*:/g)].flatMap(([, name]) => name ?? []),
);
/** Set by `next/font` on `<html>` (`variable: '--font-…'` in the root layout). */
const fontVariables = new Set(
  [...layout.matchAll(/variable: '(--[\w-]+)'/g)].flatMap(([, name]) => name ?? []),
);

describe('the app is styled by the tokens', () => {
  it('loads the generated stylesheet in the root layout', () => {
    expect(layout).toContain("import '@afa/tokens/tokens.css';");
  });

  it('chooses no colour in globals.css: every colour is a token', () => {
    const literals = globals.match(
      /#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?|hwb|lab|lch|oklab|oklch|color)\(|\b(?:white|black)\b/gi,
    );
    expect(
      literals ?? [],
      'Forgotten: a colour is a token in packages/tokens/tokens, read with var() (AGENTS.md, "Adding a token")',
    ).toEqual([]);
  });

  it('reads only custom properties that exist', () => {
    const unknown = [...globals.matchAll(/var\((--[\w-]+)/g)]
      .map(([, name]) => name as string)
      .filter(
        (name) => !tokenNames.has(name) && !declaredHere.has(name) && !fontVariables.has(name),
      );
    expect(
      [...new Set(unknown)],
      'Forgotten: var() names a token of packages/tokens/generated/tokens.css or a property globals.css declares',
    ).toEqual([]);
  });

  it('never sets a token in the app: tokens change in packages/tokens only', () => {
    const overridden = [...declaredHere].filter((name) => tokenNames.has(name));
    expect(overridden, 'Forgotten: change the DTCG source, not the app').toEqual([]);
  });
});
