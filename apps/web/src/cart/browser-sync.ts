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
  type Mutation,
  SAVED_SCHEMA,
  type SyncEngine,
  type Transport,
} from '@afa/sync';
import { formatTraceparent, type SpanContext, type Tracer } from '@afa/telemetry';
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

/** What `mutate` answers: the mutation it queued, or the rule it breaks. */
type Mutated = ReturnType<CartSync['mutate']>;

/**
 * The user's interactions with the cart, each one a span. A push belongs to the interaction of
 * the oldest mutation it carries: it continues that trace (a retry too, so one trace shows every
 * attempt) and links the other interactions of its batch (OpenTelemetry's links, for a batch).
 * The interaction's sampling decision is the push's and the server's: a trace is whole or absent.
 */
export interface Interactions {
  /** Runs `mutate` as the interaction `name` (`cart.add`) and remembers what it queued. */
  run(name: string, mutate: () => Mutated): Mutated;
}

const keyOf = ({ clientId, seq }: Mutation<unknown>) => `${seq}@${clientId}`;

function interactionsOf(tracer: Tracer) {
  /** The span of each pending mutation, at most one outbox of them: the oldest is forgotten. */
  const contexts = new Map<string, SpanContext>();
  const interactions: Interactions = {
    run(name, mutate) {
      const span = tracer.startSpan(`interaction ${name}`);
      const result = mutate();
      if (result.ok) {
        contexts.set(keyOf(result.value), span.context);
        for (const key of contexts.keys()) {
          if (contexts.size <= LIMITS.maxPending) break;
          contexts.delete(key);
        }
      }
      span.setAttributes({ 'afa.outcome': result.ok ? 'ok' : result.error.code });
      span.end(result.ok ? 'ok' : 'unset');
      return result;
    },
  };
  return {
    interactions,
    /** The interaction a push continues (its oldest), and the others it links. */
    of: (mutations: readonly Mutation<unknown>[]) => {
      const [parent = null, ...others] = mutations.flatMap(
        (mutation) => contexts.get(keyOf(mutation)) ?? [],
      );
      return { parent, links: others.filter(({ traceId }) => traceId !== parent?.traceId) };
    },
    settled: (mutations: readonly Mutation<unknown>[]) => {
      for (const mutation of mutations) contexts.delete(keyOf(mutation));
    },
  };
}

/** The class of what a failed push threw, never its message (it may hold a URL). */
const errorClass = (error: unknown) => (error instanceof Error ? error.name : typeof error);

/**
 * The engine's transport over the Server Action. A code that retrying cannot change (the input,
 * the caller) refuses the batch; a server that failed, was busy or lost a race is retried. A
 * rejection of the action itself (offline, a server down) rejects: the engine retries it too.
 */
function transportOf(
  cartId: string,
  push: (request: unknown, trace: string) => Promise<SyncCartAnswer>,
  tracer: Tracer,
  traced: ReturnType<typeof interactionsOf>,
  confirmedVersion: () => number,
): Transport<readonly CartLine[], CartMutation, MutationError> {
  return async (mutations) => {
    const span = tracer.startSpan('sync.push', {
      kind: 'client',
      ...traced.of(mutations),
      attributes: { 'afa.sync.batch': mutations.length },
    });
    let answer: SyncCartAnswer;
    try {
      answer = await push({ cartId, mutations }, formatTraceparent(span.context));
    } catch (error) {
      span.setAttributes({ 'error.type': errorClass(error) });
      span.end('error');
      throw error;
    }
    span.setAttributes({ 'afa.outcome': answer.ok ? 'ok' : answer.error.code });
    if (answer.ok) {
      for (const outcome of answer.value.outcomes) {
        if (outcome.status === 'rejected') {
          span.addEvent('sync.rejected', { 'afa.outcome': outcome.error.code });
        }
      }
      // The engine counts it in `resets`; the trace keeps it, sampled or not: the server lost
      // state.
      if (answer.value.snapshot.version < confirmedVersion()) {
        tracer.record('sync.reset', { parent: span.context });
      }
      traced.settled(mutations);
      span.end('ok');
      return { status: 'answered', answer: answer.value };
    }
    switch (answer.error.code) {
      case 'INVALID_INPUT':
      case 'UNAUTHENTICATED':
      case 'FORBIDDEN':
        traced.settled(mutations);
        span.end('unset');
        return { status: 'refused' };
      case 'RATE_LIMITED':
      case 'INTERNAL':
      case 'CONFLICT':
        span.end('error');
        throw new Error(`syncCart answered ${answer.error.code}`);
      default: {
        const unreachable: never = answer.error;
        void unreachable;
        span.end('error');
        throw new Error('syncCart answered a code this client does not know');
      }
    }
  };
}

/**
 * The browser composition root of the cart sync: one cart id per browser, one engine per tab
 * (its own client id), the outbox in Web Storage, the `syncCart` action as transport, each push a
 * span whose `traceparent` the action passes on (chapter 15). Every capability is a parameter,
 * so a test runs it with a `Map`, a fake clock, an in-memory tracer and the server function
 * in-process. A storage the browser blocks leaves a cart that lives as long as the page.
 */
export function browserCartSync({
  storage,
  syncCart: push,
  clock,
  random,
  newId,
  tracer,
}: {
  readonly storage: () => StorageLike;
  readonly syncCart: (request: unknown, trace: string) => Promise<SyncCartAnswer>;
  readonly clock: Clock;
  readonly random: () => number;
  readonly newId: () => string;
  readonly tracer: Tracer;
}): {
  readonly cartId: string;
  readonly clientId: string;
  readonly engine: CartSync;
  readonly interactions: Interactions;
} {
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

  const traced = interactionsOf(tracer);
  const engine: CartSync = createSyncEngine<readonly CartLine[], CartMutation, MutationError>({
    clientId,
    initial: [],
    apply: applyMutation,
    // The engine is read when an answer arrives, long after it is built.
    transport: transportOf(cartId, push, tracer, traced, () => engine.view().confirmed.version),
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
  return { cartId, clientId, engine, interactions: traced.interactions };
}
