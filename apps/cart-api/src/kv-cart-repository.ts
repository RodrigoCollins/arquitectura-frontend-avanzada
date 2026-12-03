import { type Cart, type CartRepository, cartOf, linesFrom, nextVersion } from '@afa/cart';
import type { KeyValueStore } from './kv';

const keyOf = (id: string) => `cart:${id}`;

/**
 * The edge runtime's adapter: one JSON record per cart in a key-value store. It passes the
 * repository contract, which checks one caller in sequence. Between its read of the version and
 * its write there is an `await`, and the store has no compare-and-swap: two saves of one cart in
 * flight at once can both succeed, and the later write wins. If the store is eventually
 * consistent, as edge key-value stores often are, a read may not see a write made elsewhere a
 * moment before, and two saves one after the other can lose the first. A store with a conditional
 * write (a database row with a version column, a single-writer object per cart) closes both.
 */
export function kvCartRepository(kv: KeyValueStore): CartRepository {
  const read = async (id: string): Promise<Cart | null> => {
    const text = await kv.get(keyOf(id));
    if (text === null) return null;
    let record: unknown;
    try {
      record = JSON.parse(text);
    } catch {
      return null;
    }
    if (typeof record !== 'object' || record === null) return null;
    const { version, lines } = record as Record<string, unknown>;
    if (!Number.isSafeInteger(version) || (version as number) < 1) return null;
    const parsed = linesFrom(lines);
    return parsed.ok ? cartOf(id, version as number, parsed.value) : null;
  };

  return {
    load: read,
    async save(cart) {
      const stored = (await read(cart.id))?.version ?? 0;
      if (cart.version !== stored) return { status: 'conflict' };
      const next = cartOf(cart.id, nextVersion(stored), cart.lines);
      await kv.put(keyOf(cart.id), JSON.stringify({ version: next.version, lines: next.lines }));
      return { status: 'saved', cart: next };
    },
  };
}
