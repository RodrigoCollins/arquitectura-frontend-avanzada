/** A value or an error, as data. Functions that return it never throw for expected failures. */
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };
