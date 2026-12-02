import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { cssVars } from '@afa/tokens';
import { buildTokens, deprecationsOf, findDeprecatedUses, sourceFiles } from '@afa/tokens/compiler';
import { describe, expect, it } from 'vitest';
import {
  colourLiteralsIn,
  customPropertyCycles,
  inlineStylesOf,
  rulesOf,
} from '../../../../tooling/css';

const repo = join(import.meta.dirname, '..', '..', '..', '..');
const globals = readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8');
const tokensCss = readFileSync(join(repo, 'packages', 'tokens', 'generated', 'tokens.css'), 'utf8');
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

  /** Each colour a stylesheet chooses itself, as `<selector> <property>: <literal>`. */
  const colourChoicesIn = (css: string) =>
    rulesOf(css).flatMap(({ selector, declarations }) =>
      declarations.flatMap(({ property, value }) =>
        colourLiteralsIn(value).map((literal) => `${selector} ${property}: ${literal}`),
      ),
    );

  it('finds a colour a stylesheet chooses, named colours included', () => {
    expect(colourChoicesIn('.a { color: red; border: 1px solid #fff; background: none }')).toEqual([
      '.a color: red',
      '.a border: #fff',
    ]);
    expect(colourChoicesIn('.a { background: transparent; color: currentColor }')).toEqual([]);
  });

  it('chooses no colour in globals.css: every colour is a token', () => {
    expect(
      colourChoicesIn(globals),
      'Forgotten: a colour is a token in packages/tokens/tokens, read with var() (AGENTS.md, "Adding a token")',
    ).toEqual([]);
  });

  it('chooses no colour in an inline style of the app either', () => {
    const chosen = sourceFiles([join(repo, 'apps', 'web', 'src')])
      .filter((file) => file.endsWith('.tsx'))
      .flatMap((file) =>
        inlineStylesOf(readFileSync(file, 'utf8')).flatMap(({ line, value }) =>
          colourLiteralsIn(value).map((literal) => `${relative(repo, file)}:${line} ${literal}`),
        ),
      );
    expect(
      chosen,
      'Forgotten: style with a class in globals.css, or read the token with var() (AGENTS.md, "Adding a token")',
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

  it('declares no custom property that reads itself, directly or through others', () => {
    const cycles = customPropertyCycles([...rulesOf(tokensCss), ...rulesOf(globals)]);
    expect(
      cycles.map((cycle) => cycle.join(' -> ')),
      'Forgotten: a property that reads itself is invalid, and what reads it falls back to the initial value',
    ).toEqual([]);
  });

  it('never sets a token in the app: tokens change in packages/tokens only', () => {
    const overridden = [...declaredHere].filter((name) => tokenNames.has(name));
    expect(overridden, 'Forgotten: change the DTCG source, not the app').toEqual([]);
  });

  it('uses no deprecated token anywhere under apps/', () => {
    const built = buildTokens();
    if (!built.ok) throw new Error('the token source does not compile');
    const deprecations = deprecationsOf(built.compiled);
    const uses = sourceFiles([join(repo, 'apps')]).flatMap((file) =>
      findDeprecatedUses(readFileSync(file, 'utf8'), deprecations).map(
        ({ line, found }) => `${relative(repo, file)}:${line} ${found}`,
      ),
    );
    expect(
      uses,
      'Forgotten: run `npm run tokens:codemod` to move off deprecated tokens (AGENTS.md, "Deprecating a token")',
    ).toEqual([]);
  });
});
