import {
  applyMutation,
  type CartLine,
  type CartMutation,
  isCartId,
  linesFrom,
  type MutationError,
  mutationFrom,
} from '@afa/cart';
import { type Clock, createSyncEngine, type SyncEngine, type Transport } from '@afa/sync';
import type { syncCart } from '../app/actions';

/** The part of the Web Storage API the root uses: `localStorage` has it, and so does a fake. */
export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** What the `syncCart` Server Action answers. */
export type SyncCartAnswer = Awaited<ReturnType<typeof syncCart>>;

export type CartSync = SyncEngine<readonly CartLine[], CartMutation, MutationError>;

/** Where the browser keeps its cart id; the outbox lives under `afa.sync.<cart id>`. */
export const CART_ID_KEY = 'afa.cart.id';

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
  const write = (key: string, value: string) => {
    try {
      storage().setItem(key, value);
    } catch {
      // A blocked or full storage: the cart lives in memory until the page closes.
    }
  };

  const stored = read(CART_ID_KEY);
  const cartId = isCartId(stored) ? stored : newId();
  if (cartId !== stored) write(CART_ID_KEY, cartId);
  const clientId = newId();
  const outboxKey = `afa.sync.${cartId}`;

  const engine = createSyncEngine<readonly CartLine[], CartMutation, MutationError>({
    clientId,
    initial: [],
    apply: applyMutation,
    transport: transportOf(cartId, push),
    clock,
    random,
    persistence: {
      store: {
        read: () => {
          const text = read(outboxKey);
          if (text === null) return null;
          try {
            return JSON.parse(text);
          } catch {
            return null;
          }
        },
        write: (saved) => write(outboxKey, JSON.stringify(saved)),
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
