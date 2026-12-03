import { defineMachine, type StateOf } from './machine';
import {
  isClientId,
  isMutationKey,
  type Mutation,
  type Outcome,
  type PushAnswer,
  type Result,
  type Snapshot,
} from './protocol';

/** Time as a port: the browser passes `Date.now` and `setTimeout`, a test a fake it drives. */
export interface Clock {
  now(): number;
  /** Runs `run` once, `ms` from now. Returns what cancels it. */
  after(ms: number, run: () => void): () => void;
}

/**
 * How mutations reach the server. It answers the push, or `refused` when the server will never
 * accept this batch (invalid input, no permission): retrying it would block the queue forever. It
 * rejects when the push did not get through (offline, a timeout, a server error): those are
 * retried.
 */
export type Transport<S, P, E> = (mutations: readonly Mutation<P>[]) => Promise<
  | { readonly status: 'answered'; readonly answer: PushAnswer<S, E> }
  | {
      readonly status: 'refused';
    }
>;

/** The shape of `Saved`. A new shape gets a new number, and a record of another reads as none. */
export const SAVED_SCHEMA = 1;

/** What the engine keeps between page loads. */
export type Saved<S, P> = {
  readonly schema: typeof SAVED_SCHEMA;
  readonly confirmed: Snapshot<S>;
  readonly pending: readonly Mutation<P>[];
};

/** Where it keeps it. What `read` answers is untrusted; `write` may throw (a full quota). */
export interface Persistence<S, P> {
  read(): unknown;
  write(saved: Saved<S, P>): void;
}

export interface Limits {
  /** Mutations waiting for the server; one more is `QUEUE_FULL`. */
  readonly maxPending: number;
  /** Mutations per push. */
  readonly batchSize: number;
  /**
   * A push with no answer after this long failed. Each failure in a row doubles it, up to 16
   * times: a fixed timeout shorter than the network's round trip would fail every retry forever.
   */
  readonly timeoutMs: number;
  /** The first retry waits about this long, and each next one twice as long... */
  readonly baseDelayMs: number;
  /** ...up to this. */
  readonly maxDelayMs: number;
  /** Rejections the view keeps, the most recent last. */
  readonly maxRejections: number;
}

export const LIMITS: Limits = Object.freeze({
  maxPending: 50,
  batchSize: 20,
  timeoutMs: 10_000,
  baseDelayMs: 500,
  maxDelayMs: 30_000,
  maxRejections: 10,
});

/**
 * When the engine pushes. One push at a time: a mutation made during a push waits for the next
 * one, so the server receives each client's mutations in order and the answers cannot overtake
 * each other. An event a state does not list is ignored (`QUEUED` while pushing or waiting).
 */
export const pushMachine = defineMachine({
  initial: 'idle',
  states: {
    idle: { QUEUED: 'pushing', SYNC: 'pushing', STOP: 'stopped' },
    pushing: { ANSWERED: 'idle', FAILED: 'waiting', STOP: 'stopped' },
    waiting: { RETRY: 'pushing', SYNC: 'pushing', STOP: 'stopped' },
    stopped: {},
  },
});

export type SyncStatus = StateOf<typeof pushMachine>;

export type EngineError = { readonly code: 'QUEUE_FULL' } | { readonly code: 'STOPPED' };

/** A mutation the server will never apply, and why. */
export type Rejection<P, E> = {
  readonly mutation: Mutation<P>;
  readonly error: E | { readonly code: 'REFUSED' };
};

/**
 * Three kinds of state, kept apart. `confirmed` is server state: what the server answered last,
 * at its version. `pending` is the client's own: intents the server has not answered yet. `state`
 * is derived, never stored: `pending` applied over `confirmed`, the optimistic view the UI shows.
 */
export type SyncView<S, P, E> = {
  readonly confirmed: Snapshot<S>;
  readonly pending: readonly Mutation<P>[];
  readonly state: S;
  readonly status: SyncStatus;
  /** Pushes that failed in a row: 0 once one gets through. */
  readonly failures: number;
  /**
   * Answers whose version was older than the confirmed one: the server lost the state (a store
   * that forgot it, a restore from a backup). The engine takes the server's word; the UI says so.
   */
  readonly resets: number;
  readonly rejections: readonly Rejection<P, E>[];
};

export interface SyncEngineConfig<S, P, E> {
  /** This engine's name in every mutation key: one per engine, never reused (one per tab). */
  readonly clientId: string;
  /** The state before the server answers anything. */
  readonly initial: S;
  /** The domain's rule, the same function the server applies. */
  readonly apply: (state: S, payload: P) => Result<S, E>;
  readonly transport: Transport<S, P, E>;
  readonly clock: Clock;
  /** In [0, 1): spreads the retries of many clients after an outage. */
  readonly random: () => number;
  readonly persistence?: {
    readonly store: Persistence<S, P>;
    /** The state as stored, or `null` when it is not one. */
    readonly decodeState: (raw: unknown) => S | null;
    readonly decodePayload: (raw: unknown) => P | null;
  };
  readonly limits?: Partial<Limits>;
}

export interface SyncEngine<S, P, E> {
  /** The same object until something changes: fit for `useSyncExternalStore`. */
  view(): SyncView<S, P, E>;
  subscribe(listener: () => void): () => void;
  /** Applies the mutation locally and queues it for the server; a rule it breaks queues nothing. */
  mutate(payload: P): Result<Mutation<P>, E | EngineError>;
  /** Pushes now: what is pending, or nothing, to pull the server's state. */
  sync(): void;
  stop(): void;
}

/** A guarded read: a getter or a proxy trap that throws reads as `null`. */
function guarded<T>(read: () => T | null): T | null {
  try {
    return read();
  } catch {
    return null;
  }
}

/**
 * What an earlier engine saved. A record of another schema is none; inside one, each part is
 * read on its own and dropped alone: a confirmed state it cannot read is the initial one, and a
 * pending entry it cannot read (a kind this version no longer knows) leaves the others in place.
 */
function savedFrom<S, P>(
  raw: unknown,
  decodeState: (raw: unknown) => S | null,
  decodePayload: (raw: unknown) => P | null,
  maxPending: number,
): { readonly confirmed: Snapshot<S> | null; readonly pending: readonly Mutation<P>[] } | null {
  const record = guarded(() => {
    if (typeof raw !== 'object' || raw === null) return null;
    const { schema, confirmed, pending } = raw as Record<string, unknown>;
    return schema === SAVED_SCHEMA && Array.isArray(pending) ? { confirmed, pending } : null;
  });
  if (record === null) return null;
  const confirmed = guarded(() => {
    const { version, state: rawState } = record.confirmed as Record<string, unknown>;
    const state = decodeState(rawState);
    if (!Number.isSafeInteger(version) || (version as number) < 0 || state === null) return null;
    return { version: version as number, state };
  });
  const pending: Mutation<P>[] = [];
  const length = guarded(() => Math.min(record.pending.length, maxPending)) ?? 0;
  for (let index = 0; index < length; index += 1) {
    const mutation = guarded(() => {
      const {
        clientId,
        seq,
        payload: rawPayload,
      } = record.pending[index] as Record<string, unknown>;
      const payload = decodePayload(rawPayload);
      return isMutationKey(clientId, seq) && payload !== null
        ? { clientId: clientId as string, seq: seq as number, payload }
        : null;
    });
    if (mutation !== null) pending.push(mutation);
  }
  return { confirmed, pending };
}

const keyOf = ({ clientId, seq }: { clientId: string; seq: number }) => `${seq}@${clientId}`;

/**
 * A local-first sync engine. A mutation shows at once (applied over the server's last state),
 * waits in an outbox, and goes to the server in order, one push at a time; the answer replaces
 * the confirmed state and settles each mutation: applied and duplicate leave the outbox, rejected
 * leaves it as a rejection (the optimistic view rolls back by itself, since it is derived). A push
 * that fails is retried with exponential backoff and jitter; the server's idempotency makes the
 * retry safe.
 */
export function createSyncEngine<S, P, E>(config: SyncEngineConfig<S, P, E>): SyncEngine<S, P, E> {
  const { clientId, apply, transport, clock, random, persistence } = config;
  // The receiver refuses a key it cannot read, and the server refuses its whole batch with it.
  if (!isClientId(clientId)) throw new RangeError('createSyncEngine: an invalid client id');
  const limits: Limits = { ...LIMITS, ...config.limits };
  const saved = persistence
    ? savedFrom(
        persistence.store.read(),
        persistence.decodeState,
        persistence.decodePayload,
        limits.maxPending,
      )
    : null;

  let confirmed: Snapshot<S> = saved?.confirmed ?? { version: 0, state: config.initial };
  let pending: readonly Mutation<P>[] = saved?.pending ?? [];
  let rejections: readonly Rejection<P, E>[] = [];
  let status: SyncStatus = pushMachine.initial;
  let failures = 0;
  let resets = 0;
  let nextSeq = 1;
  /** The push whose answer counts; a late answer of an abandoned one is ignored. */
  let inFlight: object | null = null;
  let cancelTimer: () => void = () => undefined;
  const listeners = new Set<() => void>();

  /** The derived view, kept while its inputs are the same objects: a status change keeps it. */
  let rebased: { confirmed: Snapshot<S>; pending: readonly Mutation<P>[]; state: S } | null = null;
  const rebase = (): S => {
    if (rebased?.confirmed === confirmed && rebased.pending === pending) return rebased.state;
    const state = pending.reduce((current, { payload }) => {
      const applied = apply(current, payload);
      // A pending mutation that no longer applies is left out of the view; the server decides.
      return applied.ok ? applied.value : current;
    }, confirmed.state);
    rebased = { confirmed, pending, state };
    return state;
  };

  const viewOf = (): SyncView<S, P, E> => ({
    confirmed,
    pending,
    state: rebase(),
    status,
    failures,
    resets,
    rejections,
  });
  let current = viewOf();

  const publish = () => {
    current = viewOf();
    for (const listener of [...listeners]) listener();
  };

  const persist = () => {
    try {
      persistence?.store.write({ schema: SAVED_SCHEMA, confirmed, pending });
    } catch {
      // A full or blocked storage: the outbox still works in memory until the page closes.
    }
  };

  const reject = (rejected: readonly Rejection<P, E>[]) => {
    rejections = [...rejections, ...rejected].slice(-limits.maxRejections);
  };

  const settle = (sent: readonly Mutation<P>[], answer: PushAnswer<S, E>) => {
    const sentKeys = new Set(sent.map(keyOf));
    const outcomes = new Map<string, Outcome<E>>();
    for (const outcome of answer.outcomes) {
      if (sentKeys.has(keyOf(outcome))) outcomes.set(keyOf(outcome), outcome);
    }
    const rejected: Rejection<P, E>[] = [];
    pending = pending.filter((mutation) => {
      const outcome = outcomes.get(keyOf(mutation));
      if (outcome === undefined) return true;
      if (outcome.status === 'rejected') rejected.push({ mutation, error: outcome.error });
      return false;
    });
    reject(rejected);
    // One push at a time: this answer is the newest the server gave this engine. An older version
    // than the confirmed one is no reordering, then: the server lost what it had.
    if (answer.snapshot.version < confirmed.version) resets += 1;
    confirmed = answer.snapshot;
  };

  const push = () => {
    const batch = pending.slice(0, limits.batchSize);
    const token = {};
    inFlight = token;
    cancelTimer = clock.after(limits.timeoutMs * 2 ** Math.min(failures, 4), () => failed(token));
    Promise.resolve()
      .then(() => transport(batch))
      .then(
        (result) => answered(token, batch, result),
        () => failed(token),
      );
  };

  const send = (event: Parameters<typeof pushMachine.transition>[1]) => {
    const next = pushMachine.transition(status, event);
    if (next === status) return;
    cancelTimer();
    cancelTimer = () => undefined;
    status = next;
    if (next === 'pushing') push();
    if (next === 'waiting') {
      const delay = Math.min(
        limits.maxDelayMs,
        limits.baseDelayMs * 2 ** Math.min(failures - 1, 30),
      );
      cancelTimer = clock.after(delay * (0.5 + random() / 2), () => send('RETRY'));
    }
    if (next !== 'pushing') inFlight = null;
    publish();
  };

  function answered(
    token: object,
    batch: readonly Mutation<P>[],
    result: Awaited<ReturnType<Transport<S, P, E>>>,
  ) {
    if (inFlight !== token) return;
    if (result.status === 'answered' && batch.length > 0) {
      const sent = new Set(batch.map(keyOf));
      // An answer that settles nothing it was sent is no progress: pushing again at once would
      // loop as fast as the server answers. It counts as a failure, and the engine backs off.
      if (!result.answer.outcomes.some((outcome) => sent.has(keyOf(outcome)))) return failed(token);
    }
    failures = 0;
    if (result.status === 'refused') {
      const refused = new Set(batch.map(keyOf));
      reject(
        pending
          .filter((mutation) => refused.has(keyOf(mutation)))
          .map((mutation) => ({ mutation, error: { code: 'REFUSED' } as const })),
      );
      pending = pending.filter((mutation) => !refused.has(keyOf(mutation)));
    } else {
      settle(batch, result.answer);
    }
    persist();
    send('ANSWERED');
    if (pending.length > 0) send('QUEUED');
  }

  function failed(token: object) {
    if (inFlight !== token) return;
    failures += 1;
    send('FAILED');
  }

  return {
    view: () => current,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    mutate(payload) {
      if (status === 'stopped') return { ok: false, error: { code: 'STOPPED' } };
      const applied = apply(current.state, payload);
      if (!applied.ok) return applied;
      if (pending.length >= limits.maxPending) return { ok: false, error: { code: 'QUEUE_FULL' } };
      const mutation: Mutation<P> = { clientId, seq: nextSeq, payload };
      nextSeq += 1;
      pending = [...pending, mutation];
      persist();
      publish();
      send('QUEUED');
      return { ok: true, value: mutation };
    },
    sync: () => send('SYNC'),
    stop() {
      send('STOP');
      listeners.clear();
    },
  };
}
