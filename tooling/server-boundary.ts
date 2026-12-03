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
   * The server function its whole body delegates to, or `null` when the export is anything else:
   * another statement, an argument that computes something, or not an async function. The one
   * shape accepted is `return serve(serverFunctions.<name>, <param>);` or
   * `return serve(serverFunctions.<name>, fieldsOf(<param>));`, where `<param>` is a parameter of
   * the export: nothing runs before the server function's own checks.
   */
  readonly delegatesTo: string | null;
}

const EXPORT =
  /^export\s+(?!type\s|interface\s)(?:async\s+function\s+(\w+)|(?:const|let|var|function|class)\s+(\w+)|default\b)/gm;
const DELEGATION =
  /^return serve\(serverFunctions\.(\w+), (?:fieldsOf\((\w+)\)|(\w+))(?:, (\w+))?\);$/;
const PARAMETER = /(?:^|,)\s*(\w+)\??\s*(?::|,|$)/g;

/** The names of the parameters between the parentheses of a function header. */
function parametersOf(header: string): Set<string> {
  const open = header.indexOf('(');
  const close = header.lastIndexOf(')');
  const list = open === -1 || close < open ? '' : header.slice(open + 1, close);
  return new Set([...list.matchAll(PARAMETER)].map((match) => match[1] ?? ''));
}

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
    if (open === -1 || close === -1) return { name: asyncName, delegatesTo: null };
    const delegation = DELEGATION.exec(source.slice(open + 1, close).trim());
    const argument = delegation?.[2] ?? delegation?.[3];
    const trace = delegation?.[4];
    const parameters = parametersOf(source.slice(match.index, open));
    const passedOn =
      argument !== undefined &&
      parameters.has(argument) &&
      (trace === undefined || (trace !== argument && parameters.has(trace)));
    return { name: asyncName, delegatesTo: passedOn ? (delegation?.[1] ?? null) : null };
  });
}
