import { parseAst } from 'rolldown/parseAst';

/**
 * The cache scopes of a module, read from its syntax tree (Oxc, as `importsOf`): every function
 * whose body starts with a `'use cache'` directive (or a variant, `'use cache: remote'`), and a
 * module that starts with one. A directive is a statement, so a string that spells one is not.
 */

type Node = { readonly type?: unknown; readonly [key: string]: unknown };

export interface CacheScopeSite {
  /** The function's name, or `*` for a module-level directive. */
  readonly name: string;
  /** `use cache`, `use cache: remote`, `use cache: private`, or any other variant as written. */
  readonly directive: string;
  /**
   * The parameters, which Next.js serializes into the cache key: each name, the keys of a
   * destructured object (a component's props), or `?` for one it cannot name (a rest element).
   */
  readonly params: readonly string[];
  /**
   * Inside another function: the variables it captures from there are serialized into its key
   * too (`use cache` reference, "Cache keys"), and no parameter list shows them.
   */
  readonly nested: boolean;
}

const CACHE_DIRECTIVE = /^use cache(?::.*)?$/;

/** The module's syntax tree; an empty program for a file that is not a script (JSON, CSS). */
function programOf(source: string, file: string): Node {
  if (!/\.[cm]?[jt]sx?$/.test(file)) return { type: 'Program', body: [] };
  return parseAst(source, {
    lang: /x$/.test(file) ? 'tsx' : 'ts',
    sourceType: 'module',
  }) as unknown as Node;
}

/** The cache directive a list of statements starts with, if any. */
function directiveOf(statements: unknown): string | null {
  if (!Array.isArray(statements)) return null;
  for (const statement of statements as Node[]) {
    const directive = statement['directive'];
    if (typeof directive !== 'string') return null;
    if (CACHE_DIRECTIVE.test(directive)) return directive;
  }
  return null;
}

function paramNames(params: unknown): string[] {
  if (!Array.isArray(params)) return [];
  return (params as Node[]).flatMap((param) => {
    const target = param.type === 'AssignmentPattern' ? (param['left'] as Node) : param;
    if (target.type === 'Identifier') return [String(target['name'])];
    if (target.type === 'ObjectPattern' && Array.isArray(target['properties'])) {
      return (target['properties'] as Node[]).map((property) => {
        const key = property['key'] as Node | undefined;
        return property.type === 'Property' && key?.type === 'Identifier'
          ? String(key['name'])
          : '?';
      });
    }
    return ['?'];
  });
}

const isFunction = (node: Node) =>
  node.type === 'FunctionDeclaration' ||
  node.type === 'FunctionExpression' ||
  node.type === 'ArrowFunctionExpression';

export function cacheScopesIn(source: string, file: string): CacheScopeSite[] {
  const program = programOf(source, file);
  const found: CacheScopeSite[] = [];
  const moduleDirective = directiveOf(program['body']);
  if (moduleDirective !== null) {
    found.push({ name: '*', directive: moduleDirective, params: [], nested: false });
  }
  const visit = (value: unknown, name: string, inFunction: boolean): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, name, inFunction);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const node = value as Node;
    if (node.type === 'VariableDeclarator') {
      const id = node['id'] as Node;
      visit(node['init'], id.type === 'Identifier' ? String(id['name']) : name, inFunction);
      return;
    }
    if (isFunction(node)) {
      const id = node['id'] as Node | null | undefined;
      const own = id?.type === 'Identifier' ? String(id['name']) : name;
      const body = node['body'] as Node | undefined;
      const directive = body?.type === 'BlockStatement' ? directiveOf(body['body']) : null;
      if (directive !== null) {
        found.push({
          name: own,
          directive,
          params: paramNames(node['params']),
          nested: inFunction,
        });
      }
      visit(body, own, true);
      return;
    }
    for (const key of Object.keys(node)) visit(node[key], name, inFunction);
  };
  visit(program['body'], '?', false);
  return found;
}

/**
 * The names a module imports (or re-exports) from one specifier, by the name the specifier
 * exports (`cacheTag as tag` is `cacheTag`); `*` for a namespace import or `export *`. Type-only
 * imports are left out: they reach no code.
 */
export function namedImportsOf(source: string, specifier: string, file: string): string[] {
  const names: string[] = [];
  for (const node of programOf(source, file)['body'] as Node[]) {
    const from = (node['source'] as Node | null | undefined)?.['value'];
    if (from !== specifier) continue;
    if (node['importKind'] === 'type' || node['exportKind'] === 'type') continue;
    if (node.type === 'ExportAllDeclaration') names.push('*');
    for (const part of (node['specifiers'] as Node[] | undefined) ?? []) {
      if (part['importKind'] === 'type' || part['exportKind'] === 'type') continue;
      if (part.type === 'ImportNamespaceSpecifier') names.push('*');
      if (part.type === 'ImportDefaultSpecifier') names.push('default');
      const exported = (part['imported'] ?? part['local']) as Node | undefined;
      if (part.type === 'ImportSpecifier' || part.type === 'ExportSpecifier') {
        names.push(String(exported?.['name'] ?? exported?.['value']));
      }
    }
  }
  return names;
}

/** A string literal, or a template literal with no `${}`; null for any other expression. */
function literalOf(node: Node | undefined): string | null {
  if (node?.type === 'Literal') return typeof node['value'] === 'string' ? node['value'] : null;
  const quasis = node?.['quasis'];
  if (node?.type !== 'TemplateLiteral' || !Array.isArray(quasis) || quasis.length !== 1)
    return null;
  const cooked = (quasis[0] as { value?: { cooked?: unknown } }).value?.cooked;
  return typeof cooked === 'string' ? cooked : null;
}

/**
 * The first argument of every call to a plain function name (`tagScope(...)`, not
 * `x.tagScope(...)`), in source order: its text when it is a string literal, null when it is not
 * (a variable, an expression), so a caller can refuse what it cannot read.
 */
export function firstArgumentsOf(source: string, callee: string, file: string): (string | null)[] {
  const found: { start: number; value: string | null }[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const node = value as Node;
    const target = node['callee'] as Node | undefined;
    if (
      node.type === 'CallExpression' &&
      target?.type === 'Identifier' &&
      target['name'] === callee
    ) {
      const [first] = (node['arguments'] as Node[] | undefined) ?? [];
      found.push({ start: Number(node['start']), value: literalOf(first) });
    }
    for (const key of Object.keys(node)) visit(node[key]);
  };
  visit(programOf(source, file));
  return found.sort((a, b) => a.start - b.start).map(({ value }) => value);
}

export interface ImportBinding {
  readonly specifier: string;
  /** The name the module exports: `*` for a namespace or a dynamic `import()`. */
  readonly imported: string;
  /** The name it gets here; `?` for a dynamic `import()`, whose result has no fixed name. */
  readonly local: string;
}

/**
 * Every value binding a module imports, static or dynamic (`import()` with a literal specifier),
 * with the name it is given: so a renamed `tagScope as t`, or a namespace, can be refused.
 */
export function importBindingsOf(source: string, file: string): ImportBinding[] {
  const bindings: ImportBinding[] = [];
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const node = value as Node;
    if (node.type === 'ImportDeclaration' && node['importKind'] !== 'type') {
      const specifier = String((node['source'] as Node)['value']);
      for (const part of (node['specifiers'] as Node[] | undefined) ?? []) {
        if (part['importKind'] === 'type') continue;
        const local = String((part['local'] as Node)['name']);
        const imported =
          part.type === 'ImportNamespaceSpecifier'
            ? '*'
            : part.type === 'ImportDefaultSpecifier'
              ? 'default'
              : String((part['imported'] as Node)['name'] ?? (part['imported'] as Node)['value']);
        bindings.push({ specifier, imported, local });
      }
      return;
    }
    if (node.type === 'ImportExpression') {
      const specifier = literalOf(node['source'] as Node);
      if (specifier !== null) bindings.push({ specifier, imported: '*', local: '?' });
    }
    for (const key of Object.keys(node)) visit(node[key]);
  };
  visit(programOf(source, file)['body']);
  return bindings;
}
