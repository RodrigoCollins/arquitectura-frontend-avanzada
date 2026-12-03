import {
  applyMutation,
  type CartLine,
  isCartId,
  type MutationError,
  mutationFrom,
  type Result,
} from '@afa/cart';
import { anyone, defineServerFunction, fail, ok } from '@afa/server-functions';
import { LIMITS, type Receiver } from '@afa/sync';
import { z } from 'zod';
import type { EditorPrincipal } from '../server-functions/policies';

/** A client id as the engine makes it: a UUID, or any short token of the same alphabet. */
const CLIENT_ID = /^[A-Za-z0-9_-]{1,64}$/;

/**
 * A push from a browser's sync engine. The schema bounds the envelope (the engine's own batch
 * size, imported, never copied); the payload is only bounded here, and the domain reads it
 * (`mutationFrom`), so a mutation this server does not know is rejected alone, never the batch: a
 * batch refused outright would come back on every retry.
 */
export const syncCartInput = z.object({
  cartId: z.string().max(64).refine(isCartId),
  mutations: z
    .array(
      z.object({
        clientId: z.string().regex(CLIENT_ID),
        seq: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
        payload: z.object({
          kind: z.string().max(16),
          sku: z.string().max(32),
          quantity: z.number().int().min(-1000).max(1000),
        }),
      }),
    )
    .max(LIMITS.batchSize),
});

/** The rule the receiver applies: the browser's, with the payload read as untrusted first. */
export function applyCartPayload(
  lines: readonly CartLine[],
  payload: unknown,
): Result<readonly CartLine[], MutationError> {
  const mutation = mutationFrom(payload);
  return mutation.ok ? applyMutation(lines, mutation.value) : mutation;
}

/**
 * The server side of the cart sync: each mutation applied once, the cart answered at its
 * version. Public, as a guest cart is: the cart id is a capability (a random id only its browser
 * holds), not an identity; a real store checks the owner through the session (see "Planned").
 */
export function syncCartFunction(receiver: Receiver<readonly CartLine[], unknown, MutationError>) {
  return defineServerFunction({
    name: 'syncCart',
    input: syncCartInput,
    policy: anyone<EditorPrincipal>(),
    handler: async ({ cartId, mutations }) => {
      const answer = await receiver.push(cartId, mutations);
      return answer.ok ? ok(answer.value) : fail(answer.error);
    },
  });
}
