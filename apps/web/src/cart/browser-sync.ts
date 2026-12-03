import {
  applyMutation,
  type CartLine,
  type CartMutation,
  isCartId,
  linesFrom,
  type MutationError,
  mutationFrom,
} from '@afa/cart';
import {
  type Clock,
  createSyncEngine,
  LIMITS,
  SAVED_SCHEMA,
  type SyncEngine,
  type Transport,
} from '@afa/sync';
import type { syncCart } from '../app/actions';

/** The part of the Web Storage API the root uses: `localStorage` has it, and so does a fake. */
export interface StorageLike {
  readonly length: number;
  key(index: number): string | null;
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

/** What the `syncCart` Server Action answers. */
export type SyncCartAnswer = Awaited<ReturnType<typeof syncCart>>;

export type CartSync = SyncEngine<readonly CartLine[], CartMutation, MutationError>;

/** Where the browser keeps its cart id; each tab's outbox lives under `afa.sync.<cart>.<client>`. */
export const CART_ID_KEY = 'afa.cart.id';

/** The outboxes of other tabs one tab adopts when it starts, at most. */
const MAX_ADOPTED = 16;

/**
 * The outboxes left by other tabs of this cart, merged into one record: the newest confirmed
 * state, and every pending entry once. Raw data: the engine reads it as untrusted.
 */
function mergeOutboxes(records: readonly unknown[]): unknown {
  let confirmed: unknown = null;
  let newest = -1;
  const pending: unknown[] = [];
  const seen = new Set<string>();
  for (const record of records) {
    try {
      const { schema, confirmed: snapshot, pending: entries } = record as Record<string, unknown>;
      if (schema !== SAVED_SCHEMA || !Array.isArray(entries)) continue;
      const version = (snapshot as { version?: unknown } | null)?.version;
      if (Number.isSafeInteger(version) && (version as number) > newest) {
        newest = version as number;
        confirmed = snapshot;
      }
      for (let index = 0; index < Math.min(entries.length, LIMITS.maxPending); index += 1) {
        const { clientId, seq } = entries[index] as { clientId?: unknown; seq?: unknown };
        const key = `${String(seq)}@${String(clientId)}`;
        if (seen.has(key)) continue;
        seen.add(key);
        pending.push(entries[index]);
      }
    } catch {
      // A record someone edited into something unreadable is no outbox.
    }
  }
  return { schema: SAVED_SCHEMA, confirmed, pending };
}

/**
 * The engine's transport over the Server Action. A code that retrying cannot change (the input,
 * the caller) refuses the batch; a server that failed, was busy or lost a race is retried. A
 * rejection of the action itself (offline, a server down) rejects: the engine retries it too.
 */
function transportOf(
  cartId: string,
  push: (request: unknown) => Promise<SyncCartAnswer>,
): Transport<readonly CartLine[], CartMutation, MutationError> {
  return async (mutations) => {
    const answer = await push({ cartId, mutations });
    if (answer.ok) return { status: 'answered', answer: answer.value };
    switch (answer.error.code) {
      case 'INVALID_INPUT':
      case 'UNAUTHENTICATED':
      case 'FORBIDDEN':
        return { status: 'refused' };
      case 'RATE_LIMITED':
      case 'INTERNAL':
      case 'CONFLICT':
        throw new Error(`syncCart answered ${answer.error.code}`);
      default: {
        const unreachable: never = answer.error;
        void unreachable;
        throw new Error('syncCart answered a code this client does not know');
      }
    }
  };
}

/**
 * The browser composition root of the cart sync: one cart id per browser, one engine per tab
 * (its own client id), the outbox in Web Storage, the `syncCart` action as transport. Every
 * capability is a parameter, so a test runs it with a `Map`, a fake clock and the server function
 * in-process. A storage the browser blocks leaves a cart that lives as long as the page.
 */
export function browserCartSync({
  storage,
  syncCart: push,
  clock,
  random,
  newId,
}: {
  readonly storage: () => StorageLike;
  readonly syncCart: (request: unknown) => Promise<SyncCartAnswer>;
  readonly clock: Clock;
  readonly random: () => number;
  readonly newId: () => string;
}): { readonly cartId: string; readonly clientId: string; readonly engine: CartSync } {
  const read = (key: string): string | null => {
    try {
      return storage().getItem(key);
    } catch {
      return null;
    }
  };
  const write = (key: string, value: string): boolean => {
    try {
      storage().setItem(key, value);
      return true;
    } catch {
      // A blocked or full storage: the cart lives in memory until the page closes.
      return false;
    }
  };

  const stored = read(CART_ID_KEY);
  const cartId = isCartId(stored) ? stored : newId();
  if (cartId !== stored) write(CART_ID_KEY, cartId);
  const clientId = newId();
  const prefix = `afa.sync.${cartId}.`;
  const outboxKey = `${prefix}${clientId}`;
  /**
   * The outboxes of the tabs before this one, with the text read now: adopted, and removed once
   * this one is written, but only if unchanged. A tab still open may have written again since, and
   * its newer record holds changes this tab never adopted.
   */
  const adopted: { readonly key: string; readonly text: string }[] = [];
  try {
    const store = storage();
    for (let index = 0; index < store.length && adopted.length < MAX_ADOPTED; index += 1) {
      const key = store.key(index);
      const text = key?.startsWith(prefix) ? store.getItem(key) : null;
      if (key && text !== null) adopted.push({ key, text });
    }
  } catch {
    // A blocked storage has no outbox to adopt.
  }

  const engine = createSyncEngine<readonly CartLine[], CartMutation, MutationError>({
    clientId,
    initial: [],
    apply: applyMutation,
    transport: transportOf(cartId, push),
    clock,
    random,
    persistence: {
      store: {
        read: () =>
          mergeOutboxes(
            adopted.map(({ text }) => {
              try {
                return JSON.parse(text);
              } catch {
                return null;
              }
            }),
          ),
        write: (saved) => {
          if (!write(outboxKey, JSON.stringify(saved))) return;
          // Their pending entries are in this outbox now; a push of the same mutation from two tabs
          // is a duplicate on the server, never a second add. A record that changed since it was
          // read stays: the next tab adopts it. (Two tabs can still interleave between the read
          // and the removal: one engine per browser, behind a Web Lock, closes that.)
          for (const { key, text } of adopted.splice(0)) {
            try {
              if (storage().getItem(key) === text) storage().removeItem(key);
            } catch {
              // Left behind: the next tab adopts it again, and the server dedupes.
            }
          }
        },
      },
      // Anyone with the devtools can edit the record: the domain reads it as untrusted data.
      decodeState: (raw) => {
        const lines = linesFrom(raw);
        return lines.ok ? lines.value : null;
      },
      decodePayload: (raw) => {
        const mutation = mutationFrom(raw);
        return mutation.ok ? mutation.value : null;
      },
    },
  });
  return { cartId, clientId, engine };
}
