/**
 * A prompt as a released artifact: an id, a version and the exact text. The text lives in a file
 * next to its siblings (`compose-page/v1.md`); the app pins each released fingerprint in a test,
 * so changing a prompt means adding a version, the way a block changes (chapter 2). Every run,
 * trace and eval fixture names the `key` it used.
 */
export interface Prompt {
  readonly id: string;
  readonly version: number;
  /** `id@version`: what a trace, a fixture and a log line record. */
  readonly key: string;
  readonly text: string;
  readonly fingerprint: string;
}

const PROMPT_ID = /^[a-z][a-z0-9-]{0,63}$/;

/**
 * FNV-1a, 32 bits, over the UTF-16 code units: a pin that any edit breaks, not a security hash.
 * Pure arithmetic, so the core needs no runtime's `crypto`.
 */
export function fingerprintOf(text: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index += 1) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193) >>> 0;
  }
  return hash.toString(16).padStart(8, '0');
}

export function definePrompt(input: {
  readonly id: string;
  readonly version: number;
  readonly text: string;
}): Prompt {
  if (!PROMPT_ID.test(input.id)) {
    throw new TypeError(`definePrompt: the id "${input.id}" is not lower-case kebab`);
  }
  if (!Number.isSafeInteger(input.version) || input.version < 1) {
    throw new TypeError(`definePrompt: ${input.id} needs a positive integer version`);
  }
  if (input.text.trim() === '') throw new TypeError(`definePrompt: ${input.id} has no text`);
  return Object.freeze({
    id: input.id,
    version: input.version,
    key: `${input.id}@${input.version}`,
    text: input.text,
    fingerprint: fingerprintOf(input.text),
  });
}
