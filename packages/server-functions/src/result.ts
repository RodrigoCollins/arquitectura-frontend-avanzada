/**
 * A value or an error, as data. Structurally the same as `Result` of `@afa/registry`; declared
 * again so this package depends on nothing of the page builder.
 */
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** A success. `const` keeps literal types, so the caller sees exactly what the handler returns. */
export function ok<const T>(value: T): { readonly ok: true; readonly value: T } {
  return { ok: true, value };
}

/** A domain error of the handler: a CONSTANT_CASE `code` plus plain data the client may read. */
export function fail<const E extends { readonly code: string }>(
  error: E,
): { readonly ok: false; readonly error: E } {
  return { ok: false, error };
}
