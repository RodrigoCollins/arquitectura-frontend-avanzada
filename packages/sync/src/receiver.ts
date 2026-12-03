import type { Mutation, Outcome, PushAnswer, Result, Snapshot } from './protocol';

/** The clients a doc remembers. One more forgets the one it saw least recently. */
export const MAX_CLIENTS = 32;
/** Loads, receives and saves at most this many times before it answers `CONFLICT`. */
export const MAX_ATTEMPTS = 3;

/** The last sequence number the server processed for one client. */
export type ClientMark = { readonly id: string; readonly lastSeq: number };

/**
 * What the server keeps per synced entity: the state, its version, and the mark of each client
 * it heard from, least recent first. The marks make a replay a duplicate.
 */
export type Doc<S> = Snapshot<S> & { readonly clients: readonly ClientMark[] };

export function emptyDoc<S>(state: S): Doc<S> {
  return { version: 0, state, clients: [] };
}

const isKey = (clientId: unknown, seq: unknown) =>
  typeof clientId === 'string' &&
  clientId.length > 0 &&
  clientId.length <= 64 &&
  Number.isSafeInteger(seq) &&
  (seq as number) >= 1;

/**
 * Applies each mutation at most once, in the order sent. A mutation whose sequence number is not
 * above its client's mark is a duplicate: it was processed, applied or rejected, and a replay
 * never evaluates it again (its answer was lost, not its effect). Numbers may skip; they never go
 * back. Pure: the caller loads and saves the doc. Returns the same doc when nothing changed.
 */
export function receive<S, P, E>(
  doc: Doc<S>,
  mutations: readonly Mutation<P>[],
  apply: (state: S, payload: P) => Result<S, E>,
): { readonly doc: Doc<S>; readonly outcomes: readonly Outcome<E>[] } {
  let next = doc;
  const outcomes: Outcome<E>[] = [];
  for (const { clientId, seq, payload } of mutations) {
    if (!isKey(clientId, seq)) throw new RangeError('receive: a mutation without a valid key');
    const mark = next.clients.find(({ id }) => id === clientId);
    if (mark !== undefined && seq <= mark.lastSeq) {
      outcomes.push({ clientId, seq, status: 'duplicate' });
      continue;
    }
    const result = apply(next.state, payload);
    const clients = [
      ...next.clients.filter(({ id }) => id !== clientId),
      { id: clientId, lastSeq: seq },
    ];
    next = {
      version: next.version + 1,
      state: result.ok ? result.value : next.state,
      clients: clients.slice(-MAX_CLIENTS),
    };
    outcomes.push(
      result.ok
        ? { clientId, seq, status: 'applied' }
        : { clientId, seq, status: 'rejected', error: result.error },
    );
  }
  return { doc: next, outcomes };
}

/** Where docs are kept. Each runtime brings an adapter; `memoryDocStore` is the one of the demo. */
export interface DocStore<S> {
  /** The stored doc, or `null` when there is none. */
  load(key: string): Promise<Doc<S> | null>;
  /** Stores `doc` if the stored version is still `expected` (0: nothing stored); `false` if not. */
  save(key: string, doc: Doc<S>, expected: number): Promise<boolean>;
}

export interface Receiver<S, P, E> {
  push(
    key: string,
    mutations: readonly Mutation<P>[],
  ): Promise<Result<PushAnswer<S, E>, { readonly code: 'CONFLICT' }>>;
}

/**
 * The server side of the sync: load the doc, receive the mutations, save over the version it
 * loaded. A lost race receives again on the newer doc (the outbox holds intents, so both pushes
 * count), as `cartCommands` of chapter 7 does. A pull or a pure replay writes nothing.
 */
export function createReceiver<S, P, E>({
  store,
  initial,
  apply,
}: {
  readonly store: DocStore<S>;
  readonly initial: S;
  readonly apply: (state: S, payload: P) => Result<S, E>;
}): Receiver<S, P, E> {
  return {
    async push(key, mutations) {
      for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
        const stored = (await store.load(key)) ?? emptyDoc(initial);
        const { doc, outcomes } = receive(stored, mutations, apply);
        if (doc === stored || (await store.save(key, doc, stored.version))) {
          return {
            ok: true,
            value: { snapshot: { version: doc.version, state: doc.state }, outcomes },
          };
        }
      }
      return { ok: false, error: { code: 'CONFLICT' } };
    },
  };
}
