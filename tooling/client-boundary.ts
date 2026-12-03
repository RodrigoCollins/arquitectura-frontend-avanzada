import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { parseAst } from 'rolldown/parseAst';

/**
 * A static check of the server/client boundary: from every `'use client'` module, follow the
 * value imports (type-only imports are erased), dynamic `import()` and `require()` through
 * relative paths and workspace packages, and report each server-only import a client bundle would
 * reach. A `'use server'` module is not followed: the client gets a reference to its Server
 * Actions, never their code. Bare packages other than the workspace's are not followed: the
 * forbidden list names the server entry points instead.
 */

const SERVER_ONLY = [/^server-only$/, /^next\/cache$/, /^next\/headers$/, /^node:/];
const EXTENSIONS = ['.ts', '.tsx', '/index.ts', '/index.tsx'];
const REPO_ROOT = resolve(import.meta.dirname, '..');

export interface BoundaryViolation {
  /** From the client module to the module that holds the import. */
  readonly chain: readonly string[];
  readonly specifier: string;
}

const isSource = (file: string) =>
  /\.tsx?$/.test(file) && !/\.test(-d)?\.tsx?$/.test(file) && !file.endsWith('.d.ts');

/** Every TypeScript source under a root, without tests, declarations, `node_modules` or `.next`. */
export function filesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === '.next' ? [] : filesUnder(path);
    }
    return isSource(path) ? [path] : [];
  });
}

/** True when the first statement, after comments, is this directive (`'use client'`...). */
export function hasDirective(source: string, directive: 'use client' | 'use server'): boolean {
  const code = source.replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, '');
  return new RegExp(`^['"]${directive}['"]`).test(code);
}

export function clientModules(roots: readonly string[]): string[] {
  return roots
    .flatMap(filesUnder)
    .filter((file) => hasDirective(readFileSync(file, 'utf8'), 'use client'))
    .sort();
}

export interface ImportOf {
  readonly specifier: string;
  /** `import type` or `export type`: erased, so it reaches no bundle. */
  readonly typeOnly: boolean;
}

type Node = { readonly type?: unknown; readonly start?: unknown; readonly [key: string]: unknown };

/** The text of a string literal, or of a template literal with no `${}`; null for anything else. */
function literalText(node: unknown): string | null {
  if (typeof node !== 'object' || node === null) return null;
  const { type, value, expressions, quasis } = node as Node;
  if (type === 'Literal') return typeof value === 'string' ? value : null;
  if (type !== 'TemplateLiteral' || !Array.isArray(expressions) || expressions.length > 0) {
    return null;
  }
  const [quasi] = Array.isArray(quasis) ? quasis : [];
  const cooked = (quasi as { value?: { cooked?: unknown } } | undefined)?.value?.cooked;
  return typeof cooked === 'string' ? cooked : null;
}

/**
 * The module, parsed by its extension (`.tsx` and `.jsx` as TSX), or with no file as TypeScript
 * and then as TSX. JSON and any other asset (a stylesheet) import nothing: `null`.
 */
function programOf(source: string, file?: string): unknown {
  if (file !== undefined && !/\.[cm]?[jt]sx?$/.test(file)) return null;
  const langs: readonly ('ts' | 'tsx')[] =
    file === undefined ? ['ts', 'tsx'] : [/x$/.test(file) ? 'tsx' : 'ts'];
  let failure: unknown;
  for (const lang of langs) {
    try {
      return parseAst(source, { lang, sourceType: 'module' });
    } catch (error) {
      failure = error;
    }
  }
  throw new Error(`importsOf: cannot parse ${file ?? 'the module'}`, { cause: failure });
}

/**
 * Every module a source names, in source order: static imports and re-exports, side-effect
 * imports, dynamic `import()`, `require()` and `import x = require()`, each with a literal
 * specifier (a computed one cannot be followed). It parses the source with the parser Rolldown
 * uses (Oxc), so a comment or a string that spells an import is not one. `typeOnly` marks what
 * compiles away: `import type`, `export type` and `import('x')` in a type. With `file`, its
 * extension picks the parser, and a non-script file (JSON, CSS) imports nothing. Shared with every
 * boundaries test.
 */
export function importsOf(source: string, file?: string): ImportOf[] {
  const found: { start: number; specifier: string; typeOnly: boolean }[] = [];
  const add = (at: Node, from: unknown, typeOnly: boolean) => {
    const specifier = literalText(from);
    if (specifier !== null) {
      found.push({ start: typeof at.start === 'number' ? at.start : 0, specifier, typeOnly });
    }
  };
  const visit = (value: unknown): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item);
      return;
    }
    if (typeof value !== 'object' || value === null) return;
    const node = value as Node;
    switch (node.type) {
      case 'ImportDeclaration':
        add(node, node['source'], node['importKind'] === 'type');
        break;
      case 'ExportNamedDeclaration':
      case 'ExportAllDeclaration':
        add(node, node['source'], node['exportKind'] === 'type');
        break;
      case 'ImportExpression':
        add(node, node['source'], false);
        break;
      case 'TSImportType':
        add(node, node['argument'] ?? node['source'], true);
        break;
      case 'TSExternalModuleReference':
        add(node, node['expression'], false);
        break;
      case 'CallExpression': {
        const callee = node['callee'] as Node | undefined;
        const [first] = Array.isArray(node['arguments']) ? node['arguments'] : [];
        if (callee?.type === 'Identifier' && callee['name'] === 'require') add(node, first, false);
        break;
      }
    }
    for (const key of Object.keys(node)) visit(node[key]);
  };
  visit(programOf(source, file));
  return found
    .sort((a, b) => a.start - b.start)
    .map(({ specifier, typeOnly }) => ({ specifier, typeOnly }));
}

function resolveFile(base: string): string | null {
  if (existsSync(base) && statSync(base).isFile()) return base;
  const found = EXTENSIONS.map((extension) => `${base}${extension}`).find((path) =>
    existsSync(path),
  );
  return found ?? null;
}

/** `@afa/<name>[/<subpath>]` through the `exports` of the workspace package. */
function resolveWorkspace(specifier: string): string | null {
  const [, scope, name, ...rest] = /^(@afa)\/([^/]+)(?:\/(.+))?$/.exec(specifier) ?? [];
  if (scope === undefined || name === undefined) return null;
  for (const folder of ['packages', 'apps']) {
    const manifest = join(REPO_ROOT, folder, name, 'package.json');
    if (!existsSync(manifest)) continue;
    const exportsMap: Record<string, string> = JSON.parse(readFileSync(manifest, 'utf8')).exports;
    const subpath = rest[0] === undefined ? '.' : `./${rest[0]}`;
    for (const [key, target] of Object.entries(exportsMap)) {
      if (key === subpath) return join(dirname(manifest), target);
      const [prefix, suffix] = key.split('*');
      if (suffix !== undefined && prefix !== undefined && subpath.startsWith(prefix)) {
        const star = subpath.slice(prefix.length, subpath.length - suffix.length);
        return join(dirname(manifest), target.replace('*', star));
      }
    }
  }
  return null;
}

/**
 * The file a specifier names, from the module at `from`: relative paths and `@afa/*` exports.
 * Null for any other package (React, Next.js): those are not followed.
 */
export function resolveImport(from: string, specifier: string): string | null {
  return specifier.startsWith('.')
    ? resolveFile(resolve(dirname(from), specifier))
    : resolveWorkspace(specifier);
}

/**
 * The callbacks of `walkClientGraph`, each optional. Their `chain` runs from the `'use client'`
 * module to the module being visited, both included: for `serverOnly`, the module that holds the
 * import.
 */
interface GraphVisitor {
  /** Called once per module, before its imports are followed. */
  readonly module?: (source: string, chain: readonly string[]) => void;
  /** Called for each server-only import, in source order, where the walk meets it. */
  readonly serverOnly?: (specifier: string, chain: readonly string[]) => void;
}

/**
 * Visits every module a client bundle holds: each `'use client'` module and what it imports, by
 * value, through relative paths and `@afa/*` exports, once each. A `'use server'` module is not
 * visited (the client gets a reference to its actions). Calls `visitor` along the way.
 */
function walkClientGraph(roots: readonly string[], visitor: GraphVisitor): void {
  const visited = new Set<string>();
  const visit = (file: string, from: readonly string[]) => {
    if (visited.has(file)) return;
    visited.add(file);
    const source = readFileSync(file, 'utf8');
    // A Server Action module stays on the server; a client imports a reference to its actions.
    if (from.length > 0 && hasDirective(source, 'use server')) return;
    const chain = [...from, file];
    visitor.module?.(source, chain);
    for (const { specifier, typeOnly } of importsOf(source, file)) {
      if (typeOnly) continue;
      if (SERVER_ONLY.some((pattern) => pattern.test(specifier))) {
        visitor.serverOnly?.(specifier, chain);
        continue;
      }
      const target = resolveImport(file, specifier);
      if (target !== null) visit(target, chain);
    }
  };
  for (const file of clientModules(roots)) visit(file, []);
}

export function clientBoundaryViolations(roots: readonly string[]): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];
  walkClientGraph(roots, {
    serverOnly: (specifier, chain) => violations.push({ chain, specifier }),
  });
  return violations;
}

export interface EnvRead {
  /** From the client module to the module that reads the variable. */
  readonly chain: readonly string[];
  /** The read as written: `process.env.API_KEY`, or `process.env` for the whole object. */
  readonly read: string;
}

const ENV_READ = /process\.env(?:\.(\w+)|\[\s*(['"])(\w+)\2\s*\])?/g;
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g;
const PUBLIC_ENV = /^NEXT_PUBLIC_/;

/**
 * Every environment read a client bundle would hold, except `NEXT_PUBLIC_*` (the only variables
 * Next.js inlines into client code). A non-public variable becomes an empty string in the
 * browser, and the whole `process.env` object is a leak waiting for a bundler that inlines it.
 */
export function clientEnvReads(roots: readonly string[]): EnvRead[] {
  const reads: EnvRead[] = [];
  walkClientGraph(roots, {
    module: (source, chain) => {
      const code = source.replace(COMMENTS, '$1');
      for (const match of code.matchAll(ENV_READ)) {
        const name = match[1] ?? match[3];
        if (name !== undefined && PUBLIC_ENV.test(name)) continue;
        reads.push({ chain, read: match[0] });
      }
    },
  });
  return reads;
}
