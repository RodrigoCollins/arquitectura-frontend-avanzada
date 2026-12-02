/**
 * Every way a token source can be wrong, by name. The compiler never throws on a bad source: it
 * collects every issue, so one run names all of them.
 */
export type TokenIssueCode =
  /** A token or group name that is not lowercase kebab-case (it becomes a CSS custom property). */
  | 'INVALID_NAME'
  /** A member that is neither a token (it has `$value`) nor a group (an object). */
  | 'INVALID_GROUP'
  /** A token with no `$type` of its own, from a group, or from the token it references. */
  | 'MISSING_TYPE'
  /** A `$type` the format does not define. */
  | 'INVALID_TYPE'
  /** A type or value the format defines and this compiler does not output yet. */
  | 'UNSUPPORTED_TYPE'
  /** A DTCG property this compiler does not read yet (`$extends`, `$root`, a group's `$deprecated`). */
  | 'UNSUPPORTED_FEATURE'
  /** A `$value` that does not match its type. */
  | 'INVALID_VALUE'
  /** `{a.b}` names no token. */
  | 'UNKNOWN_REFERENCE'
  /** References that lead back to where they started. */
  | 'CIRCULAR_REFERENCE'
  /** A token whose declared type differs from the type of the token it references. */
  | 'TYPE_MISMATCH'
  /** Two paths that become the same CSS custom property (`a.b-c` and `a-b.c`). */
  | 'NAME_COLLISION'
  /** A resolver document outside the subset this compiler reads. */
  | 'INVALID_RESOLVER'
  /** A token one theme or brand defines and another does not. */
  | 'MISSING_IN_CONTEXT';

export interface TokenIssue {
  readonly code: TokenIssueCode;
  /** The dotted token path, or the resolver location, the issue is about. */
  readonly path: string;
  readonly message: string;
}

export const issue = (code: TokenIssueCode, path: string, message: string): TokenIssue => ({
  code,
  path,
  message,
});

export const formatIssue = ({ code, path, message }: TokenIssue): string =>
  `${code} ${path}: ${message}`;
