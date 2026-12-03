import type { KeyValueStore } from '../kv';

/** A `KeyValueStore` over a `Map`, for the tests: what a deployment binds to a real store. */
export function memoryKv(entries: Iterable<readonly [string, string]> = []) {
  const items = new Map<string, string>(entries);
  const store: KeyValueStore = {
    get: async (key) => items.get(key) ?? null,
    put: async (key, value) => {
      items.set(key, value);
    },
  };
  return { store, items };
}
