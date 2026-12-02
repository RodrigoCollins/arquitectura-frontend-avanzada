import type { Compiled, TokenInfo } from './compile.ts';
import { referenceOf } from './resolve.ts';

type Names = Pick<TokenInfo, 'path' | 'cssVar' | 'key'>;

export interface Deprecation extends Names {
  /** The `$deprecated` explanation, when the source gives one. */
  readonly message: string | undefined;
  /** The first token the explanation references (`{color.on-select}`), if it is not deprecated. */
  readonly replacement: Names | undefined;
}

export interface DeprecatedUse {
  readonly line: number;
  readonly path: string;
  readonly found: string;
}

const names = ({ path, cssVar, key }: TokenInfo): Names => ({ path, cssVar, key });
const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Every deprecated token, and what replaces it. */
export function deprecationsOf(compiled: Compiled): Deprecation[] {
  const byPath = new Map(compiled.tokens.map((token) => [token.path, token]));
  return compiled.tokens.flatMap((token) => {
    if (token.deprecated === false) return [];
    const message = token.deprecated === true ? undefined : token.deprecated;
    const named = message?.match(/\{[^{}]+\}/)?.[0];
    const target = named === undefined ? undefined : byPath.get(referenceOf(named) ?? '');
    const replacement = target && target.deprecated === false ? names(target) : undefined;
    return [{ ...names(token), message, replacement }];
  });
}

/**
 * The spellings of a token in a codebase: the custom property (`--color-select-ink`), the key of
 * the generated module (`.colorSelectInk`, `['colorSelectInk']`, or a property of an object
 * pattern: `{ colorSelectInk }`, `{ colorSelectInk: ink }`) and a DTCG reference
 * (`{color.select-ink}`). Each must end where the name ends: `--color-select-ink-2` is another.
 * A shorthand keeps its local name, so the code after it still compiles:
 * `{ colorSelectInk }` becomes `{ colorOnSelect: colorSelectInk }`.
 */
function patternsOf({ cssVar, key, path }: Names): {
  pattern: RegExp;
  rewrite: (replacement: Names, quote: string) => string;
}[] {
  const name = escapeRegExp(key);
  return [
    {
      pattern: new RegExp(`(?<![\\w-])${escapeRegExp(cssVar)}(?![\\w-])`, 'g'),
      rewrite: (n) => n.cssVar,
    },
    { pattern: new RegExp(`\\.${name}(?![\\w$])`, 'g'), rewrite: (n) => `.${n.key}` },
    {
      pattern: new RegExp(`\\[\\s*(['"\`])${name}\\1\\s*\\]`, 'g'),
      rewrite: (n, quote) => `[${quote}${n.key}${quote}]`,
    },
    {
      pattern: new RegExp(`(?<=[{,]\\s*)${name}(?=\\s*:)`, 'g'),
      rewrite: (n) => n.key,
    },
    {
      pattern: new RegExp(`(?<=[{,]\\s*)${name}(?=\\s*[,}=])`, 'g'),
      rewrite: (n) => `${n.key}: ${key}`,
    },
    { pattern: new RegExp(escapeRegExp(`{${path}}`), 'g'), rewrite: (n) => `{${n.path}}` },
  ];
}

export function findDeprecatedUses(
  text: string,
  deprecations: readonly Deprecation[],
): DeprecatedUse[] {
  const uses: (DeprecatedUse & { index: number })[] = [];
  for (const deprecation of deprecations) {
    for (const { pattern } of patternsOf(deprecation)) {
      for (const match of text.matchAll(pattern)) {
        const line = text.slice(0, match.index).split('\n').length;
        uses.push({ line, path: deprecation.path, found: match[0], index: match.index });
      }
    }
  }
  return uses.sort((a, b) => a.index - b.index).map(({ index: _, ...use }) => use);
}

/**
 * The codemod: rewrites each use of a deprecated token to its replacement. A string transform,
 * not an AST one, because the spellings live in CSS, TypeScript and JSON alike and each is a
 * whole name (see `patternsOf`). TypeScript 7 ships no stable JavaScript compiler API to build on
 * (TS 7.0.2 ships only `typescript/unstable/*`).
 */
export function migrate(
  text: string,
  deprecations: readonly Deprecation[],
): { text: string; replaced: number } {
  let replaced = 0;
  let result = text;
  for (const deprecation of deprecations) {
    const { replacement } = deprecation;
    if (replacement === undefined) continue;
    for (const { pattern, rewrite } of patternsOf(deprecation)) {
      result = result.replace(pattern, (_match, quote: unknown) => {
        replaced += 1;
        return rewrite(replacement, typeof quote === 'string' ? quote : '');
      });
    }
  }
  return { text: result, replaced };
}
