import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';

/**
 * A static check of the server/client boundary: from every `'use client'` module, follow the
 * value imports (type-only imports are erased) through relative paths and workspace packages,
 * and report each server-only import a client bundle would reach. Bare packages other than the
 * workspace's are not followed: the forbidden list names the server entry points instead.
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

function filesUnder(root: string): string[] {
  return readdirSync(root, { withFileTypes: true }).flatMap((entry) => {
    const path = join(root, entry.name);
    if (entry.isDirectory()) {
      return entry.name === 'node_modules' || entry.name === '.next' ? [] : filesUnder(path);
    }
    return isSource(path) ? [path] : [];
  });
}

/** True when the first statement, after comments, is the `'use client'` directive. */
function isClientModule(source: string): boolean {
  const code = source.replace(/^(?:\s|\/\/[^\n]*\n|\/\*[\s\S]*?\*\/)*/, '');
  return /^['"]use client['"]/.test(code);
}

export function clientModules(roots: readonly string[]): string[] {
  return roots
    .flatMap(filesUnder)
    .filter((file) => isClientModule(readFileSync(file, 'utf8')))
    .sort();
}

/** Value imports and re-exports, plus side-effect imports; `import type` is skipped. */
function valueImportsOf(source: string): string[] {
  return [
    ...source.matchAll(/^\s*(?:import|export)\s+(type\s+)?(?:[^'"]*?\sfrom\s+)?['"]([^'"]+)['"]/gm),
  ]
    .filter(([, typeOnly]) => typeOnly === undefined)
    .map(([, , specifier]) => specifier ?? '');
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

export function clientBoundaryViolations(roots: readonly string[]): BoundaryViolation[] {
  const violations: BoundaryViolation[] = [];
  const visited = new Set<string>();
  const visit = (file: string, chain: readonly string[]) => {
    if (visited.has(file)) return;
    visited.add(file);
    const path = [...chain, file];
    for (const specifier of valueImportsOf(readFileSync(file, 'utf8'))) {
      if (SERVER_ONLY.some((pattern) => pattern.test(specifier))) {
        violations.push({ chain: path, specifier });
        continue;
      }
      const target = specifier.startsWith('.')
        ? resolveFile(resolve(dirname(file), specifier))
        : resolveWorkspace(specifier);
      if (target !== null) visit(target, path);
    }
  };
  for (const file of clientModules(roots)) visit(file, []);
  return violations;
}
