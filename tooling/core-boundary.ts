import { readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { parseAst } from 'rolldown/parseAst';
import { type ImportOf, importsOf } from './client-boundary.ts';

/**
 * The boundary of a core package, as data: what its modules may import and whether they may name
 * a global of one runtime. Every `boundaries.contract.test.ts` states its rule here and runs it
 * through `coreBoundaryContract`, so the nine cores and the edge worker share one walk, one
 * parser and one message.
 */
export interface CoreRule {
  /** What a failure calls it: "the sync core". */
  readonly name: string;
  /** The folder the rule covers, every subfolder included. */
  readonly srcDir: string;
  /** Why the rule exists, said as what to do: the second half of the failure message. */
  readonly why: string;
  /** Paths, relative to `srcDir`, that the rule leaves out (tests and test support always are). */
  readonly outside?: (path: string) => boolean;
  /** True for a rule over test support (`src/testing/`): its tests must import what it does. */
  readonly withTests?: boolean;
  /** An import that is neither relative inside the core nor allowed here is a finding. */
  readonly mayImport?: (imported: ImportOf) => boolean;
  /** True for a core that runs in every runtime: it names no global of one. */
  readonly runtimeFree?: boolean;
  /** More globals this core must not name (`URLSearchParams` for the URL codec). */
  readonly alsoGlobals?: readonly string[];
}

export interface CoreFile {
  /** Relative to the rule's `srcDir`, with `/`. */
  readonly path: string;
  readonly source: string;
}

const isTest = (path: string): boolean => /\.test(-d)?\.tsx?$/.test(path);

/** The test support of the folder the rule covers, at its root: `testing/`, `__testing__/`. */
const isSupport = (path: string): boolean => /^(__testing__|testing)\//.test(path);

const walk = (dir: string, prefix: string): string[] =>
  readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = prefix === '' ? entry.name : `${prefix}/${entry.name}`;
    if (entry.isDirectory()) return walk(join(dir, entry.name), path);
    return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [path] : [];
  });

/** Every module the rule covers, in every subfolder, sorted. */
export function coreFilesOf(rule: CoreRule): CoreFile[] {
  return walk(rule.srcDir, '')
    .filter(
      (path) =>
        !isSupport(path) &&
        (rule.withTests === true || !isTest(path)) &&
        !(rule.outside?.(path) ?? false),
    )
    .sort()
    .map((path) => ({ path, source: readFileSync(join(rule.srcDir, path), 'utf8') }));
}

/** A relative import that resolves inside the core, from the folder of the module that holds it. */
const staysInside = (path: string, specifier: string): boolean => {
  if (!/^\.\.?(\/|$)/.test(specifier)) return false;
  const target = posix.normalize(posix.join(posix.dirname(path), specifier));
  return target !== '..' && !target.startsWith('../');
};

/** `<path> imports <specifier>`, for each import the rule does not allow. */
export function importFindings(files: readonly CoreFile[], rule: CoreRule): string[] {
  return files.flatMap(({ path, source }) =>
    importsOf(source, path)
      .filter(
        (imported) =>
          !staysInside(path, imported.specifier) && !(rule.mayImport?.(imported) ?? false),
      )
      .map(({ specifier }) => `${path} imports ${specifier}`),
  );
}

/** Globals that only some runtime has: Node, the browser, a bundler. A port asks for them. */
const RUNTIME_GLOBALS = [
  'process',
  'window',
  'self',
  'document',
  'location',
  'history',
  'navigation',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'globalThis',
  'global',
  'require',
  'Buffer',
  'fetch',
  'crypto',
  'performance',
  'setTimeout',
  'setInterval',
  'setImmediate',
  'queueMicrotask',
  'requestAnimationFrame',
  'structuredClone',
  'eval',
];

/** The clock and the dice: members of a global that is pure otherwise. */
const IMPURE_MEMBERS: Readonly<Record<string, readonly string[]>> = {
  Date: ['now'],
  Math: ['random'],
};

/**
 * What TypeScript erases at build: these declarations, and the keys that hold a type anywhere
 * (`x: T`, `(): T`, `<T>`, `f<T>()`, `as T`, `implements I`). Everything else runs: an enum, a
 * namespace, a parameter property and `export =` are walked like any other code.
 */
const TYPE_ONLY = new Set([
  'TSTypeAliasDeclaration',
  'TSInterfaceDeclaration',
  'TSDeclareFunction',
  'TSIndexSignature',
]);
const TYPE_KEYS = [
  'typeAnnotation',
  'returnType',
  'typeParameters',
  'typeArguments',
  'superTypeArguments',
  'implements',
];

/** `declare const x`, `declare module`, `declare global`: a claim about the runtime, no code. */
const isAmbient = (node: Node): boolean => node['declare'] === true;

type Node = { readonly type?: unknown; readonly start?: unknown; readonly [key: string]: unknown };

/** A node of the AST, or null (`typeof null` is 'object': the cast keeps it null). */
const nodeAt = (value: unknown): Node | null =>
  typeof value === 'object' && !Array.isArray(value) ? (value as Node | null) : null;

/** The name of an identifier: Oxc gives every `Identifier` a string `name`. */
const nameOf = (value: unknown): string | null => {
  const node = nodeAt(value);
  return node?.type === 'Identifier' ? (node['name'] as string) : null;
};

/** The name of a member: `a.b` and `a['b']` both give `b`. */
const memberName = (node: Node): string | null => {
  if (node['computed'] !== true) return nameOf(node['property']);
  const value = nodeAt(node['property'])?.['value'];
  return typeof value === 'string' ? value : null;
};

/** Every name the module binds itself: a declaration, a parameter, an import, a catch. */
function declaredNames(program: unknown): Set<string> {
  const names = new Set<string>();
  const bind = (pattern: unknown): void => {
    const node = nodeAt(pattern);
    const name = nameOf(node);
    if (name !== null) names.add(name);
    if (node?.type === 'AssignmentPattern') bind(node['left']);
    if (node?.type === 'RestElement') bind(node['argument']);
    if (node?.type === 'ArrayPattern') (node['elements'] as unknown[]).forEach(bind);
    if (node?.type === 'ObjectPattern') {
      for (const property of node['properties'] as unknown[]) {
        const item = nodeAt(property);
        bind(item?.type === 'RestElement' ? item : item?.['value']);
      }
    }
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const node = nodeAt(value);
    if (node === null) return;
    if (isAmbient(node)) return;
    switch (node.type) {
      case 'FunctionDeclaration':
      case 'FunctionExpression':
      case 'ArrowFunctionExpression':
        bind(node['id']);
        (node['params'] as unknown[]).forEach(bind);
        break;
      case 'VariableDeclarator':
      case 'ClassDeclaration':
      case 'TSEnumDeclaration':
      case 'TSModuleDeclaration':
        bind(node['id']);
        break;
      case 'CatchClause':
        bind(node['param']);
        break;
      case 'ImportSpecifier':
      case 'ImportDefaultSpecifier':
      case 'ImportNamespaceSpecifier':
        bind(node['local']);
        break;
    }
    for (const key of Object.keys(node)) visit(node[key]);
  };
  visit(program);
  return names;
}

export interface GlobalRead {
  /** `fetch`, `Date.now`, `new Date()`, `import()`... */
  readonly name: string;
  readonly line: number;
}

/**
 * Every read of a global of one runtime, in source order. It parses the module with Oxc, so a
 * string, a comment, a property (`port.fetch`), a key, a method and a type are not reads. A name
 * the module declares anywhere (a parameter called `fetch`, a port) is not a global in that
 * module: a deliberate approximation, pinned as a blind spot in `core-boundary.test.ts`.
 */
export function runtimeGlobalsIn(
  source: string,
  file = 'module.ts',
  also: readonly string[] = [],
): GlobalRead[] {
  const program = parseAst(source, { lang: /x$/.test(file) ? 'tsx' : 'ts', sourceType: 'module' });
  const banned = new Set([...RUNTIME_GLOBALS, ...also]);
  const declared = declaredNames(program);
  const found: { start: number; name: string }[] = [];
  const at = (node: Node, name: string) => {
    found.push({ start: typeof node.start === 'number' ? node.start : 0, name });
  };
  const isGlobal = (name: string | null): name is string => name !== null && !declared.has(name);
  const impure = (object: string | null, member: string | null): object is string =>
    isGlobal(object) && member !== null && (IMPURE_MEMBERS[object]?.includes(member) ?? false);

  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      value.forEach(visit);
      return;
    }
    const node = nodeAt(value);
    if (node === null) return;
    const type = String(node.type);
    if (TYPE_ONLY.has(type)) return;
    /** The keys of this node that hold names, not reads. */
    let names: readonly string[] = [];
    switch (type) {
      case 'VariableDeclaration':
        if (!isAmbient(node)) break;
        // `declare const localStorage` says the global exists here: that is what the rule forbids.
        for (const declarator of node['declarations'] as unknown[]) {
          const name = nameOf(nodeAt(declarator)?.['id']);
          if (name !== null && banned.has(name)) at(node, `declare ${name}`);
        }
        return;
      case 'TSModuleDeclaration':
        if (isAmbient(node)) return;
        names = ['id'];
        break;
      case 'TSEnumDeclaration':
      case 'TSEnumMember':
        names = ['id'];
        break;
      case 'Identifier': {
        const name = nameOf(node);
        if (isGlobal(name) && banned.has(name)) at(node, name);
        return;
      }
      case 'ExportNamedDeclaration':
        // `export { a } from './b'` names another module's export, not a binding of this one.
        if (node['source'] !== null) names = ['specifiers'];
        break;
      case 'ExportSpecifier':
        // `export { fetch }` reads `fetch`; `export { a as window }` only names the export.
        names = ['exported'];
        break;
      case 'ImportSpecifier':
      case 'ImportDefaultSpecifier':
      case 'ImportNamespaceSpecifier':
        return;
      case 'MemberExpression': {
        const object = nameOf(node['object']);
        const member = memberName(node);
        if (impure(object, member)) at(node, `${object}.${member}`);
        names = node['computed'] === true ? [] : ['property'];
        break;
      }
      case 'VariableDeclarator': {
        // `const { now } = Date` reads Date.now.
        const object = nameOf(node['init']);
        const pattern = nodeAt(node['id']);
        for (const property of pattern?.type === 'ObjectPattern'
          ? (pattern['properties'] as unknown[])
          : []) {
          const key = nameOf(nodeAt(property)?.['key']);
          if (impure(object, key)) at(node, `${object}.${key}`);
        }
        break;
      }
      case 'NewExpression':
      case 'CallExpression': {
        // `new Date()` and `Date()` read the clock; `new Date(0)` is a value.
        const callee = nameOf(node['callee']);
        if (
          callee === 'Date' &&
          isGlobal(callee) &&
          (node['arguments'] as unknown[]).length === 0
        ) {
          at(node, type === 'NewExpression' ? 'new Date()' : 'Date()');
        }
        break;
      }
      case 'ImportExpression':
        at(node, 'import()');
        break;
      case 'Property':
      case 'PropertyDefinition':
      case 'MethodDefinition':
        // A key is a name; a shorthand `{ fetch }` still reads its value.
        names = node['computed'] === true ? [] : ['key'];
        break;
      case 'LabeledStatement':
      case 'BreakStatement':
      case 'ContinueStatement':
        names = ['label'];
        break;
    }
    for (const key of Object.keys(node)) {
      if (!names.includes(key) && !TYPE_KEYS.includes(key)) visit(node[key]);
    }
  };
  visit(program);
  // The walk visits the keys of each node in source order, so `found` already is.
  const lineOf = (offset: number) => source.slice(0, offset).split('\n').length;
  return found.map(({ start, name }) => ({ name, line: lineOf(start) }));
}

/** `<path>:<line> names <global>`, for a core that runs in every runtime. */
export function globalFindings(files: readonly CoreFile[], rule: CoreRule): string[] {
  if (rule.runtimeFree !== true) return [];
  return files.flatMap(({ path, source }) =>
    runtimeGlobalsIn(source, path, rule.alsoGlobals).map(
      ({ name, line }) => `${path}:${line} names ${name}`,
    ),
  );
}
