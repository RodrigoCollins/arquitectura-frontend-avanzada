import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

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

/** Block and line comments; a `//` right after `:` is a URL in a string, not a comment. */
const COMMENTS = /\/\*[\s\S]*?\*\/|(^|[^:])\/\/[^\n]*/g;
const STATIC_IMPORT = /^\s*(?:import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm;
/** `import('x')` and `require('x')` with a literal specifier; a computed one cannot be followed. */
const CALL_IMPORT = /\b(?:import|require)\s*\(\s*['"]([^'"]+)['"]\s*\)/g;

/**
 * Every module a source names, in source order: static imports and re-exports, side-effect
 * imports, dynamic `import()` and `require()`. Shared with the registry's boundaries test.
 */
export function importsOf(source: string): ImportOf[] {
  // A comment that mentions `import('x')` imports nothing; its line breaks stay, for `^`.
  const code = source.replace(COMMENTS, (comment, before: string | undefined) =>
    before === undefined ? comment.replace(/[^\n]/g, '') : before,
  );
  const found = [
    ...[...code.matchAll(STATIC_IMPORT)].map((match) => ({
      index: match.index,
      specifier: match[2] ?? '',
      typeOnly: match[1] !== undefined,
    })),
    ...[...code.matchAll(CALL_IMPORT)].map((match) => ({
      index: match.index,
      specifier: match[1] ?? '',
      typeOnly: false,
    })),
  ];
  return found
    .sort((a, b) => a.index - b.index)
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
    for (const { specifier, typeOnly } of importsOf(source)) {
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
