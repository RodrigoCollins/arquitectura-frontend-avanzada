import {
  addItem,
  type Cart,
  type CartError,
  type CartLine,
  cartOf,
  isSku,
  MAX_QUANTITY,
  type Result,
  setQuantity,
} from './cart';

/**
 * A change to a cart as data, so it can wait in an outbox, cross a network and be applied on the
 * server by the same rule. `add` is an intent that composes ("one more mug": two devices adding
 * both count); `set` is the person's last word on a line ("three mugs"), so the last one applied
 * wins.
 */
export type CartMutation =
  | { readonly kind: 'add'; readonly sku: string; readonly quantity: number }
  | { readonly kind: 'set'; readonly sku: string; readonly quantity: number };

export type MutationError = CartError | { readonly code: 'INVALID_MUTATION' };

/** The lines after the mutation, or the rule it breaks. */
export function applyMutation(
  lines: readonly CartLine[],
  mutation: CartMutation,
): Result<readonly CartLine[], CartError> {
  // The id and the version are the sync's business, not the rule's.
  const cart = cartOf('lines', 0, lines);
  let changed: Result<Cart, CartError>;
  switch (mutation.kind) {
    case 'add':
      changed = addItem(cart, mutation.sku, mutation.quantity);
      break;
    case 'set':
      changed = setQuantity(cart, mutation.sku, mutation.quantity);
      break;
    default: {
      // A new kind without its case is a type error here, not a silent `set`.
      const unknown: never = mutation;
      throw new TypeError(`applyMutation: unknown kind ${(unknown as { kind: string }).kind}`);
    }
  }
  return changed.ok ? { ok: true, value: changed.value.lines } : changed;
}

const invalid = { ok: false, error: { code: 'INVALID_MUTATION' } } as const;

/**
 * A mutation from data the domain did not write: a request, a browser's storage, a model's tool
 * call. Every read is guarded and keys it does not declare are left out.
 */
export function mutationFrom(
  raw: unknown,
): Result<CartMutation, { readonly code: 'INVALID_MUTATION' }> {
  try {
    if (typeof raw !== 'object' || raw === null) return invalid;
    const { kind, sku, quantity } = raw as { kind?: unknown; sku?: unknown; quantity?: unknown };
    if ((kind !== 'add' && kind !== 'set') || !isSku(sku) || !Number.isInteger(quantity)) {
      return invalid;
    }
    const least = kind === 'add' ? 1 : 0;
    if ((quantity as number) < least || (quantity as number) > MAX_QUANTITY) return invalid;
    return { ok: true, value: Object.freeze({ kind, sku, quantity: quantity as number }) };
  } catch {
    return invalid;
  }
}
