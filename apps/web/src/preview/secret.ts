import { createHash, timingSafeEqual } from 'node:crypto';

const digest = (value: string) => createHash('sha256').update(value).digest();

/**
 * Whether a preview request carries the configured secret. Preview is off when no secret is
 * configured. Both sides are hashed first, so the comparison takes the same time whatever the
 * length or the first wrong character of the guess.
 */
export function isPreviewSecret(given: string | null, expected: string | undefined): boolean {
  if (expected === undefined || expected === '' || given === null) return false;
  return timingSafeEqual(digest(given), digest(expected));
}
