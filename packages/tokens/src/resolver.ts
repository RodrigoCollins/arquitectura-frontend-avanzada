import { issue, type TokenIssue } from './issues.ts';

/** Reads the token file a `{ "$ref": "<file>" }` source names; `undefined` when there is none. */
export type ReadSource = (ref: string) => unknown;

/** The two modifiers this compiler reads; each becomes a `data-*` attribute in the CSS. */
export const MODIFIERS = ['brand', 'theme'] as const;
export type ModifierName = (typeof MODIFIERS)[number];

interface Modifier {
  /** Context names in document order, the default first. */
  readonly contexts: readonly string[];
  readonly sources: Readonly<Record<string, readonly unknown[]>>;
}

type Step = { readonly set: readonly unknown[] } | { readonly modifier: ModifierName };

export interface Resolver {
  readonly modifiers: Readonly<Record<ModifierName, Modifier>>;
  readonly order: readonly Step[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const hasValue = (value: unknown) => isObject(value) && '$value' in value;

/**
 * Merges token trees in order (Resolver module 2025.10, section 4.1.4): groups merge, a token
 * declared again replaces the earlier one whole.
 */
export function mergeTrees(trees: readonly unknown[]): Record<string, unknown> {
  const merge = (into: Record<string, unknown>, from: Record<string, unknown>) => {
    for (const [key, value] of Object.entries(from)) {
      const current = into[key];
      into[key] =
        isObject(current) && isObject(value) && !hasValue(current) && !hasValue(value)
          ? merge({ ...current }, value)
          : value;
    }
    return into;
  };
  return trees.reduce<Record<string, unknown>>(
    (merged, tree) => (isObject(tree) ? merge(merged, tree) : merged),
    {},
  );
}

/**
 * Reads the subset of a resolver document (Resolver module 2025.10) this compiler supports:
 * `version` 2025.10, `sets` of sources, the modifiers `brand` and `theme` with a `default`, and a
 * `resolutionOrder` of `$ref`s to them. Inline sets and modifiers in the order are not read.
 */
export function readResolver(document: unknown): {
  resolver: Resolver | null;
  issues: TokenIssue[];
} {
  const issues: TokenIssue[] = [];
  const fail = (path: string, message: string) => {
    issues.push(issue('INVALID_RESOLVER', path, message));
  };
  if (!isObject(document)) {
    fail('', 'a resolver is a JSON object.');
    return { resolver: null, issues };
  }
  if (document['version'] !== '2025.10') fail('version', 'must be "2025.10".');

  const sets = isObject(document['sets']) ? document['sets'] : {};
  const rawModifiers = isObject(document['modifiers']) ? document['modifiers'] : {};
  const modifiers: Partial<Record<ModifierName, Modifier>> = {};
  for (const [name, raw] of Object.entries(rawModifiers)) {
    const path = `modifiers.${name}`;
    if (!(MODIFIERS as readonly string[]).includes(name)) {
      fail(path, `only the modifiers ${MODIFIERS.join(' and ')} are compiled.`);
      continue;
    }
    const contexts = isObject(raw) && isObject(raw['contexts']) ? raw['contexts'] : null;
    const fallback = isObject(raw) ? raw['default'] : undefined;
    if (contexts === null || typeof fallback !== 'string' || !(fallback in contexts)) {
      fail(path, 'needs contexts and a default that names one of them.');
      continue;
    }
    const names = [fallback, ...Object.keys(contexts).filter((context) => context !== fallback)];
    const sources = Object.fromEntries(
      names.map((context) => {
        const list = contexts[context];
        return [context, Array.isArray(list) ? list : []];
      }),
    );
    modifiers[name as ModifierName] = { contexts: names, sources };
  }
  for (const name of MODIFIERS) {
    if (!(name in rawModifiers)) fail(`modifiers.${name}`, 'is required.');
  }

  const order: Step[] = [];
  const steps = Array.isArray(document['resolutionOrder']) ? document['resolutionOrder'] : [];
  steps.forEach((step, index) => {
    const ref = isObject(step) ? step['$ref'] : undefined;
    const [, kind, name] =
      typeof ref === 'string' ? (/^#\/(sets|modifiers)\/(.+)$/.exec(ref) ?? []) : [];
    if (kind === 'sets' && name !== undefined && isObject(sets[name])) {
      const sources = (sets[name] as Record<string, unknown>)['sources'];
      order.push({ set: Array.isArray(sources) ? sources : [] });
    } else if (kind === 'modifiers' && name !== undefined && modifiers[name as ModifierName]) {
      order.push({ modifier: name as ModifierName });
    } else if (!(kind === 'modifiers' && name !== undefined && name in rawModifiers)) {
      // A modifier that is declared but invalid already has its own issue.
      fail(`resolutionOrder.${index}`, 'is not a $ref to a declared set or modifier.');
    }
  });

  if (issues.length > 0) return { resolver: null, issues };
  return { resolver: { modifiers: modifiers as Record<ModifierName, Modifier>, order }, issues };
}

/** The merged token tree for one context of each modifier, before any alias is resolved. */
export function treeFor(
  resolver: Resolver,
  inputs: Readonly<Record<ModifierName, string>>,
  read: ReadSource,
): { tree: Record<string, unknown>; issues: TokenIssue[] } {
  const issues: TokenIssue[] = [];
  const load = (source: unknown): unknown => {
    if (!isObject(source) || !('$ref' in source)) return source;
    const ref = source['$ref'];
    const tree = typeof ref === 'string' && !ref.includes('#') ? read(ref) : undefined;
    if (tree === undefined) issues.push(issue('INVALID_RESOLVER', String(ref), 'cannot be read.'));
    return tree;
  };
  const trees = resolver.order.flatMap((step) =>
    'set' in step
      ? step.set.map(load)
      : (resolver.modifiers[step.modifier].sources[inputs[step.modifier]] ?? []).map(load),
  );
  return { tree: mergeTrees(trees), issues };
}
