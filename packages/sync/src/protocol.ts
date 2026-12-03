/**
 * What a client and the server say to each other. Plain data only: it crosses a network, a
 * server function and a browser's storage. Generic over the state `S`, the mutation payload `P`
 * and the domain error `E`, so the sync core knows no domain.
 */

/** A value or an error, as data (the same shape as the `Result` of the other cores). */
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

/** A client id: one engine's name in its mutation keys (a UUID fits). */
const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function isClientId(value: unknown): value is string {
  return typeof value === 'string' && CLIENT_ID.test(value);
}

/** A mutation key: a client id and a sequence number from 1 to the largest safe integer. */
export function isMutationKey(clientId: unknown, seq: unknown): boolean {
  return isClientId(clientId) && Number.isSafeInteger(seq) && (seq as number) >= 1;
}

/**
 * An intent, not a state ("add one mug", never "the cart holds three mugs"), keyed for
 * idempotency: `clientId` names one engine (one tab), `seq` grows with every mutation it makes.
 * The pair is unique, so the server applies a mutation once however many times it arrives.
 */
export type Mutation<P> = {
  readonly clientId: string;
  readonly seq: number;
  readonly payload: P;
};

/** The server's state at a version: the version grows with every mutation it processes. */
export type Snapshot<S> = {
  readonly version: number;
  readonly state: S;
};

/** What the server did with one mutation. */
export type Outcome<E> =
  | { readonly clientId: string; readonly seq: number; readonly status: 'applied' }
  | { readonly clientId: string; readonly seq: number; readonly status: 'duplicate' }
  | {
      readonly clientId: string;
      readonly seq: number;
      readonly status: 'rejected';
      readonly error: E;
    };

/** The answer to a push: the server's state after it, and one outcome per mutation sent. */
export type PushAnswer<S, E> = {
  readonly snapshot: Snapshot<S>;
  readonly outcomes: readonly Outcome<E>[];
};
