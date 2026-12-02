import type { DeclaredToken } from './flatten.ts';
import { issue, type TokenIssue } from './issues.ts';
import { formatValue } from './values.ts';

/** A token with its type known and its value written as CSS. */
export interface ResolvedToken {
  readonly path: string;
  readonly type: string;
  /** The literal CSS value, after following every reference. */
  readonly css: string;
  /** The token `$value` names directly (`{a.b}` gives `a.b`), when it is a reference. */
  readonly reference?: string;
  readonly description: string | undefined;
  readonly deprecated: boolean | string;
}

/** Format module 2025.10, section 7.1: a reference is the whole value, `{group.token}`. */
const REFERENCE = /^\{([^{}]+)\}$/;

export const referenceOf = (value: unknown): string | null => {
  if (typeof value !== 'string') return null;
  return REFERENCE.exec(value)?.[1] ?? null;
};

/**
 * Follows every alias to its literal. A literal is validated against its type once; an alias
 * takes the type of its target (section 7) and fails if it declares another one. References must
 * not be circular (section 7): each token on a cycle is named, a token that only leads into one
 * stays unresolved without an issue of its own.
 */
export function resolveTokens(declared: ReadonlyMap<string, DeclaredToken>): {
  tokens: Map<string, ResolvedToken>;
  issues: TokenIssue[];
} {
  const issues: TokenIssue[] = [];
  const done = new Map<string, ResolvedToken | null>();
  const onCycle = new Set<string>();

  const resolve = (path: string, stack: readonly string[]): ResolvedToken | null => {
    const known = done.get(path);
    if (known !== undefined) return known;
    const token = declared.get(path) as DeclaredToken;
    const result = resolveOne(token, stack);
    done.set(path, result);
    return result;
  };

  const resolveOne = (token: DeclaredToken, stack: readonly string[]): ResolvedToken | null => {
    const { path, description, deprecated } = token;
    const target = referenceOf(token.value);
    if (target === null) {
      if (token.type === undefined) {
        issues.push(issue('MISSING_TYPE', path, 'no $type on the token or its groups.'));
        return null;
      }
      const formatted = formatValue(token.type, token.value, path);
      if (!formatted.ok) {
        issues.push(formatted.issue);
        return null;
      }
      return { path, type: token.type, css: formatted.css, description, deprecated };
    }
    if (!declared.has(target)) {
      issues.push(issue('UNKNOWN_REFERENCE', path, `{${target}} names no token.`));
      return null;
    }
    const start = stack.indexOf(target);
    if (start !== -1 || target === path) {
      const cycle = [...stack.slice(start === -1 ? stack.length : start), path];
      for (const member of cycle) {
        if (onCycle.has(member)) continue;
        onCycle.add(member);
        issues.push(
          issue('CIRCULAR_REFERENCE', member, `${[...cycle, cycle[0]].join(' -> ')} is a cycle.`),
        );
      }
      return null;
    }
    const resolved = resolve(target, [...stack, path]);
    if (resolved === null) return null;
    if (token.type !== undefined && token.type !== resolved.type) {
      issues.push(
        issue('TYPE_MISMATCH', path, `declares ${token.type}, {${target}} is ${resolved.type}.`),
      );
      return null;
    }
    return {
      path,
      type: resolved.type,
      css: resolved.css,
      reference: target,
      description,
      deprecated,
    };
  };

  for (const path of declared.keys()) {
    if (!onCycle.has(path)) resolve(path, []);
  }
  const tokens = new Map<string, ResolvedToken>();
  for (const [path, token] of done) if (token !== null) tokens.set(path, token);
  return { tokens, issues };
}
