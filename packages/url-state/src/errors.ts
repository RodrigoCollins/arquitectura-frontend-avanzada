/** Why a definition was refused. Definitions are module-level code: they throw at load, on purpose. */
export type UrlDefinitionCode =
  | 'INVALID_VALUE'
  | 'DUPLICATE_VALUE'
  | 'INVALID_DEFAULT'
  | 'INVALID_PATTERN'
  | 'INVALID_LIMIT'
  | 'INVALID_KEY'
  | 'INVALID_VERSION'
  | 'INVALID_MIGRATION'
  | 'DEFAULTS_DRIFT'
  | 'TOO_LONG'
  | 'TOO_MANY_PARAMS';

export class UrlDefinitionError extends Error {
  override readonly name = 'UrlDefinitionError';
  readonly code: UrlDefinitionCode;

  constructor(code: UrlDefinitionCode, message: string) {
    super(`${code}: ${message}`);
    this.code = code;
  }
}

/** A state that is not one of the codec's: a bug of the caller, so `encode` throws. */
export class UrlStateError extends Error {
  override readonly name = 'UrlStateError';
}
