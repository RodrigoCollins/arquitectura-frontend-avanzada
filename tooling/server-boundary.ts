import { readFileSync } from 'node:fs';
import { filesUnder, hasDirective } from './client-boundary';

/**
 * Static checks of the server side of the boundary. A `'use server'` module is a list of public
 * endpoints: every export a client can call by its action ID. These helpers let a contract test
 * hold each export to one shape (a thin adapter that delegates to a defined server function) and
 * find the function-level directives that would make an endpoint nobody listed.
 */

/** The files whose first statement, after comments, is `'use server'`. */
export function serverModules(roots: readonly string[]): string[] {
  return roots
    .flatMap(filesUnder)
    .filter((file) => hasDirective(readFileSync(file, 'utf8'), 'use server'))
    .sort();
}

const DIRECTIVE_LINE = /^\s*(['"])use server\1;?\s*$/;

/** The 1-based lines of every `'use server'` directive that is not the module's own. */
export function inlineServerDirectives(source: string): number[] {
  const lines = source.split('\n');
  const own = hasDirective(source, 'use server');
  let seenOwn = false;
  const found: number[] = [];
  lines.forEach((line, index) => {
    if (!DIRECTIVE_LINE.test(line)) return;
    if (own && !seenOwn) {
      seenOwn = true;
      return;
    }
    found.push(index + 1);
  });
  return found;
}

export interface ServerExport {
  readonly name: string;
  /**
   * The server function its whole body delegates to (`return serve(serverFunctions.<name>, …);`),
   * or `null` when the export is anything else: another statement, or not an async function.
   */
  readonly delegatesTo: string | null;
}

const EXPORT =
  /^export\s+(?!type\s|interface\s)(?:async\s+function\s+(\w+)|(?:const|let|var|function|class)\s+(\w+)|default\b)/gm;
const DELEGATION = /^return serve\(serverFunctions\.(\w+),[^;]*\);$/;

/**
 * The value exports of a `'use server'` module, in source order (type exports are erased). The
 * body of an async function runs from its header to the first `}` at column 0, which is how the
 * formatter closes a top-level function.
 */
export function serverExports(source: string): ServerExport[] {
  return [...source.matchAll(EXPORT)].map((match) => {
    const asyncName = match[1];
    if (asyncName === undefined) return { name: match[2] ?? 'default', delegatesTo: null };
    const open = source.indexOf('{\n', match.index);
    const close = source.indexOf('\n}', open);
    const body = open === -1 || close === -1 ? '' : source.slice(open + 1, close).trim();
    return { name: asyncName, delegatesTo: DELEGATION.exec(body)?.[1] ?? null };
  });
}
