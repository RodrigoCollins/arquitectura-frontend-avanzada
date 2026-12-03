/**
 * The store the edge runtime binds: string values under string keys. The shape of the key-value
 * stores of edge platforms, reduced to the two calls the adapters make. It offers no
 * compare-and-swap and promises no read-your-writes, which is why a save here is not atomic (see
 * `kvCartRepository`).
 */
export interface KeyValueStore {
  get(key: string): Promise<string | null>;
  put(key: string, value: string): Promise<void>;
}
