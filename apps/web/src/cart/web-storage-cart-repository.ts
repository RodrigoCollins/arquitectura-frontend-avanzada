import { type Cart, type CartRepository, cartOf, linesFrom, nextVersion } from '@afa/cart';

/** The part of the Web Storage API the adapter uses: `localStorage` has it, and so does a fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

const PREFIX = 'afa.cart.';
/** The shape of the stored record. A new shape gets a new number, and old records read as none. */
const SCHEMA = 1;

/**
 * The browser's adapter: one JSON record per cart in Web Storage. `storage` is a function so the
 * adapter can be made during a server render, where there is no `localStorage`; it is read on
 * each call, and an access the browser refuses (a blocked storage, a full quota) rejects.
 *
 * Anyone with the devtools can edit the record, so it is read as untrusted data: a record that is
 * not valid JSON, has another schema or holds invalid lines is no cart.
 */
export function webStorageCartRepository(storage: () => StorageLike): CartRepository {
  const read = (id: string): Cart | null => {
    const text = storage().getItem(PREFIX + id);
    if (text === null) return null;
    let record: unknown;
    try {
      record = JSON.parse(text);
    } catch {
      return null;
    }
    if (typeof record !== 'object' || record === null) return null;
    const { schema, version, lines } = record as Record<string, unknown>;
    if (schema !== SCHEMA || !Number.isSafeInteger(version) || (version as number) < 1) return null;
    const parsed = linesFrom(lines);
    return parsed.ok ? cartOf(id, version as number, parsed.value) : null;
  };

  return {
    async load(id) {
      return read(id);
    },
    async save(cart) {
      // Read and write with no `await` between them: one tab cannot interleave its own saves.
      const stored = read(cart.id)?.version ?? 0;
      if (cart.version !== stored) return { status: 'conflict' };
      const next = cartOf(cart.id, nextVersion(stored), cart.lines);
      storage().setItem(
        PREFIX + cart.id,
        JSON.stringify({ schema: SCHEMA, version: next.version, lines: next.lines }),
      );
      return { status: 'saved', cart: next };
    },
  };
}
