/** The built-in error classes: a name outside this list was written by whoever threw. */
const BUILT_IN = new Set([
  'Error',
  'TypeError',
  'RangeError',
  'ReferenceError',
  'SyntaxError',
  'URIError',
  'EvalError',
  'AggregateError',
]);

/**
 * What a log may say about a thrown value: its built-in class, or a system error's code
 * (`ENOENT`), never its message, and never a name the thrower chose: a remote's error may quote a
 * token, a host or a path. Even `instanceof` is guarded: a thrown proxy can throw from its traps.
 */
export function kindOf(error: unknown): string {
  try {
    if (!(error instanceof Error)) return typeof error;
    const { code, name } = error as { readonly code?: unknown; readonly name?: unknown };
    if (typeof code === 'string' && /^E[A-Z]+$/.test(code)) return code;
    return typeof name === 'string' && BUILT_IN.has(name) ? name : 'Error';
  } catch {
    return 'unknown';
  }
}
