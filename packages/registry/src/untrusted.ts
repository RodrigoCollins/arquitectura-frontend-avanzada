import type { Result } from './result';

// Readers of untrusted input: every read is guarded, and a throw becomes data.

/** A thrown value is untrusted input too: turning it into a string may throw again. */
export function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return 'unprintable thrown value';
  }
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  try {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    // `Array.isArray` throws on a revoked proxy: an object that cannot be read is not a block.
    return false;
  }
}

/**
 * Reads one field of untrusted input. A getter or a proxy trap may throw, so every read of
 * `raw` goes through here and a throw becomes data (the error is its message).
 */
export function readField(record: Record<string, unknown>, key: string): Result<unknown, string> {
  try {
    return { ok: true, value: record[key] };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

/**
 * Copies the items of `raw.blocks` with a plain index loop: never `blocks.map`, which an own
 * property or a proxy could replace, and every read inside one `try`.
 */
export function blocksOf(raw: unknown): Result<readonly unknown[], string> {
  const notAnArray = { ok: false, error: '"blocks" is not an array' } as const;
  if (!isRecord(raw)) return notAnArray;
  try {
    const blocks = raw['blocks'];
    if (!Array.isArray(blocks)) return notAnArray;
    const items: unknown[] = [];
    for (let index = 0; index < blocks.length; index++) items.push(blocks[index]);
    return { ok: true, value: items };
  } catch (error) {
    return { ok: false, error: `reading "blocks" threw: ${messageOf(error)}` };
  }
}
