/** One schema issue, as the client receives it: a message and a plain path. */
export interface InputIssue {
  readonly message: string;
  readonly path: readonly (string | number)[];
}

/**
 * The errors every server function may answer, whatever its handler does. An INTERNAL error
 * carries an id and nothing else; the server log keeps its class and stack frames (see `redactIncident`).
 */
export type ServerFunctionError =
  | { readonly code: 'INVALID_INPUT'; readonly issues: readonly InputIssue[] }
  | { readonly code: 'UNAUTHENTICATED' }
  | { readonly code: 'FORBIDDEN' }
  | { readonly code: 'RATE_LIMITED' }
  | { readonly code: 'INTERNAL'; readonly errorId: string };

export type ReservedCode = ServerFunctionError['code'];

export const RESERVED_CODES: readonly ReservedCode[] = Object.freeze([
  'INVALID_INPUT',
  'UNAUTHENTICATED',
  'FORBIDDEN',
  'RATE_LIMITED',
  'INTERNAL',
]);

export class ServerFunctionDefinitionError extends Error {
  override readonly name = 'ServerFunctionDefinitionError';
  constructor(
    readonly code:
      | 'INVALID_NAME'
      | 'MISSING_INPUT'
      | 'MISSING_POLICY'
      | 'MISSING_HANDLER'
      | 'INVALID_POLICY_NAME',
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}
