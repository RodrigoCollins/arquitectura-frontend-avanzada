import { flatten } from './flatten.ts';
import { issue, type TokenIssue } from './issues.ts';
import { type ResolvedToken, resolveTokens } from './resolve.ts';
import { type ModifierName, type ReadSource, readResolver, treeFor } from './resolver.ts';

/** What every brand and theme share about a token: its names, type and documentation. */
export interface TokenInfo {
  /** The dotted DTCG path, `color.ink-muted`. */
  readonly path: string;
  /** The CSS custom property, `--color-ink-muted`. */
  readonly cssVar: string;
  /** The TypeScript key, `colorInkMuted`. */
  readonly key: string;
  readonly type: string;
  readonly description: string | undefined;
  readonly deprecated: boolean | string;
}

export interface Compiled {
  /** Brand contexts, the default first. */
  readonly brands: readonly string[];
  /** Theme contexts, the default first. */
  readonly themes: readonly string[];
  /** Every token, in the order of the default brand and theme. */
  readonly tokens: readonly TokenInfo[];
  /** Brand, then theme, then path. */
  readonly values: Readonly<
    Record<string, Readonly<Record<string, ReadonlyMap<string, ResolvedToken>>>>
  >;
}

export type CompileResult =
  | { readonly ok: true; readonly compiled: Compiled }
  | { readonly ok: false; readonly issues: readonly TokenIssue[] };

export const cssVarOf = (path: string) => `--${path.replaceAll('.', '-')}`;
export const keyOf = (path: string) =>
  path.replace(/[.-]([a-z0-9])/g, (_, next: string) => next.toUpperCase());

/**
 * Compiles a resolver document: merges the sources of each brand and theme in resolution order,
 * then resolves the aliases of that merged tree (Resolver module 2025.10, section 6.3). Every
 * brand and theme must define the same tokens. Issues are collected, each reported once.
 */
export function compile(document: unknown, read: ReadSource): CompileResult {
  const { resolver, issues: resolverIssues } = readResolver(document);
  if (resolver === null) return { ok: false, issues: resolverIssues };

  const issues: TokenIssue[] = [];
  const reported = new Set<string>();
  const report = (found: readonly TokenIssue[]) => {
    for (const item of found) {
      const id = `${item.code} ${item.path}`;
      if (reported.has(id)) continue;
      reported.add(id);
      issues.push(item);
    }
  };

  const brands = resolver.modifiers.brand.contexts;
  const themes = resolver.modifiers.theme.contexts;
  const values: Record<string, Record<string, Map<string, ResolvedToken>>> = {};
  const declaredIn = new Map<string, string[]>();
  const order: string[] = [];
  let unreadable = false;
  const permutations = brands.flatMap((brand) => themes.map((theme) => ({ brand, theme })));

  for (const inputs of permutations) {
    const { tree, issues: readIssues } = treeFor(
      resolver,
      inputs as Record<ModifierName, string>,
      read,
    );
    if (readIssues.length > 0) {
      report(readIssues);
      unreadable = true;
      continue;
    }
    const { tokens: declared, issues: flatIssues } = flatten(tree);
    report(flatIssues);
    for (const path of declared.keys()) {
      if (!declaredIn.has(path)) {
        declaredIn.set(path, []);
        order.push(path);
      }
      declaredIn.get(path)?.push(`${inputs.brand}/${inputs.theme}`);
    }
    const { tokens, issues: resolveIssues } = resolveTokens(declared);
    report(resolveIssues);
    values[inputs.brand] ??= {};
    (values[inputs.brand] as Record<string, Map<string, ResolvedToken>>)[inputs.theme] = tokens;
  }

  // A source that cannot be read makes every other issue noise: name only the files.
  if (unreadable)
    return { ok: false, issues: issues.filter(({ code }) => code === 'INVALID_RESOLVER') };

  for (const [path, contexts] of declaredIn) {
    if (contexts.length === permutations.length) continue;
    const missing = permutations
      .map(({ brand, theme }) => `${brand}/${theme}`)
      .filter((context) => !contexts.includes(context));
    report([issue('MISSING_IN_CONTEXT', path, `not defined for ${missing.join(', ')}.`)]);
  }

  const byCss = new Map<string, string>();
  const byKey = new Map<string, string>();
  for (const path of order) {
    const other = byCss.get(cssVarOf(path)) ?? byKey.get(keyOf(path));
    if (other !== undefined) {
      report([issue('NAME_COLLISION', path, `has the CSS or TypeScript name of ${other}.`)]);
    }
    byCss.set(cssVarOf(path), path);
    byKey.set(keyOf(path), path);
  }

  if (issues.length > 0) return { ok: false, issues };

  const base = values[brands[0] as string]?.[themes[0] as string] as Map<string, ResolvedToken>;
  const tokens = order.map((path): TokenInfo => {
    const token = base.get(path) as ResolvedToken;
    return {
      path,
      cssVar: cssVarOf(path),
      key: keyOf(path),
      type: token.type,
      description: token.description,
      deprecated: token.deprecated,
    };
  });
  return { ok: true, compiled: { brands, themes, tokens, values } };
}
