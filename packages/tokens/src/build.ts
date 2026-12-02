import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative } from 'node:path';
import { type Compiled, compile } from './compile.ts';
import { printCss } from './css.ts';
import type { TokenIssue } from './issues.ts';
import { printTypeScript } from './typescript.ts';

const PACKAGE_DIR = join(import.meta.dirname, '..');
export const REPO_DIR = join(PACKAGE_DIR, '..', '..');
/** The DTCG sources: one resolver document and the token files it names. */
export const TOKENS_DIR = join(PACKAGE_DIR, 'tokens');
export const RESOLVER_FILE = 'tokens.resolver.json';
/** Committed, so the app, the type checker and a reader of the repository need no build step. */
export const GENERATED = {
  css: join(PACKAGE_DIR, 'generated', 'tokens.css'),
  ts: join(PACKAGE_DIR, 'generated', 'tokens.ts'),
} as const;

export type Built =
  | { readonly ok: true; readonly compiled: Compiled; readonly css: string; readonly ts: string }
  | { readonly ok: false; readonly issues: readonly TokenIssue[] };

/** Reads a token file by its `$ref`; a file that is missing or not JSON is `undefined`. */
const readFrom = (dir: string) => (ref: string) => {
  const file = join(dir, ref);
  if (!existsSync(file)) return undefined;
  try {
    return JSON.parse(readFileSync(file, 'utf8')) as unknown;
  } catch {
    return undefined;
  }
};

/** Compiles the sources of `dir` and prints both outputs, in memory. */
export function buildTokens(dir: string = TOKENS_DIR): Built {
  const read = readFrom(dir);
  const result = compile(read(RESOLVER_FILE), read);
  if (!result.ok) return result;
  const source = relative(REPO_DIR, join(dir, RESOLVER_FILE));
  return {
    ok: true,
    compiled: result.compiled,
    css: printCss(result.compiled, source),
    ts: printTypeScript(result.compiled, source),
  };
}

const SCANNED = /\.(css|tsx?|jsx?|mjs|json)$/;
const SKIPPED = new Set(['node_modules', '.next', 'generated']);

/** The files under `roots` that may spell a token: styles, code and JSON. */
export function sourceFiles(roots: readonly string[]): string[] {
  const walk = (path: string): string[] => {
    if (!statSync(path).isDirectory()) return SCANNED.test(path) ? [path] : [];
    return readdirSync(path)
      .filter((name) => !SKIPPED.has(name))
      .sort()
      .flatMap((name) => walk(join(path, name)));
  };
  return roots.filter((root) => existsSync(root)).flatMap(walk);
}
