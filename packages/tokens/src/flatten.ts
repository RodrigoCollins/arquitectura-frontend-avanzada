import { issue, type TokenIssue } from './issues.ts';

/** A token as declared: its type may still come from the token it references. */
export interface DeclaredToken {
  readonly path: string;
  readonly type: string | undefined;
  readonly value: unknown;
  readonly description: string | undefined;
  /** DTCG `$deprecated`: `true`, `false` or the explanation. */
  readonly deprecated: boolean | string;
}

/**
 * Stricter than DTCG on purpose (the format forbids only a leading `$`, `{`, `}` and `.`): every
 * segment of a path becomes part of a CSS custom property and of a TypeScript key, so it is
 * lowercase kebab-case.
 */
const NAME = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/**
 * Walks a DTCG tree (Format module 2025.10, sections 5 and 6) into a map of dotted paths. A JSON
 * object with `$value` is a token, any other object is a group; a token's type is its own
 * `$type`, else the nearest group's (section 6.7.3).
 */
export function flatten(tree: unknown): {
  tokens: Map<string, DeclaredToken>;
  issues: TokenIssue[];
} {
  const tokens = new Map<string, DeclaredToken>();
  const issues: TokenIssue[] = [];

  const visit = (node: Record<string, unknown>, prefix: string, inherited: string | undefined) => {
    const groupType = typeof node['$type'] === 'string' ? node['$type'] : inherited;
    for (const [name, child] of Object.entries(node)) {
      if (name.startsWith('$')) continue;
      const path = prefix === '' ? name : `${prefix}.${name}`;
      if (!NAME.test(name)) {
        issues.push(issue('INVALID_NAME', path, `"${name}" is not lowercase kebab-case.`));
        continue;
      }
      if (!isObject(child)) {
        issues.push(issue('INVALID_GROUP', path, 'is neither a token ($value) nor a group.'));
        continue;
      }
      if (!('$value' in child)) {
        visit(child, path, groupType);
        continue;
      }
      const deprecated = child['$deprecated'];
      tokens.set(path, {
        path,
        type: typeof child['$type'] === 'string' ? child['$type'] : groupType,
        value: child['$value'],
        description: typeof child['$description'] === 'string' ? child['$description'] : undefined,
        deprecated: typeof deprecated === 'string' || deprecated === true ? deprecated : false,
      });
    }
  };

  if (isObject(tree)) visit(tree, '', undefined);
  else issues.push(issue('INVALID_GROUP', '', 'a token file holds one JSON object.'));
  return { tokens, issues };
}
