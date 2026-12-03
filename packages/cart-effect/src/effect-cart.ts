import {
  addItem,
  type Cart,
  type CartRepository,
  type CommandError,
  emptyCart,
  isCartId,
  MAX_ATTEMPTS,
  type SaveResult,
} from '@afa/cart';
import { Context, Data, Effect, Layer } from 'effect';

/** A domain error, in the error channel instead of a `Result` value. */
export class CartRefused extends Data.TaggedError('CartRefused')<{
  readonly error: CommandError;
}> {}

/** A port that failed. In the plain service this is a rejection the type does not show. */
export class StoreFailed extends Data.TaggedError('StoreFailed')<{ readonly cause: unknown }> {}

/** The repository port as an Effect service: its failures are part of its type. */
export class Carts extends Context.Service<
  Carts,
  {
    readonly load: (id: string) => Effect.Effect<Cart | null, StoreFailed>;
    readonly save: (cart: Cart) => Effect.Effect<SaveResult, StoreFailed>;
  }
>()('Carts') {}

/** Any adapter of the plain port, as a layer: the adapters are shared, not rewritten. */
export const cartsFrom = (repository: CartRepository) =>
  Layer.succeed(Carts, {
    load: (id) =>
      Effect.tryPromise({
        try: () => repository.load(id),
        catch: (cause) => new StoreFailed({ cause }),
      }),
    save: (cart) =>
      Effect.tryPromise({
        try: () => repository.save(cart),
        catch: (cause) => new StoreFailed({ cause }),
      }),
  });

/**
 * `cartCommands().add` of `@afa/cart`, written as an Effect: the same domain functions, the same
 * check of the cart the repository answers, the same optimistic retry. The service it needs is in its type (`Carts`), and a runtime runs it only
 * after it provides a layer for it.
 */
export const addToCart = (id: string, sku: string, quantity: number) =>
  Effect.gen(function* () {
    if (!isCartId(id)) return yield* new CartRefused({ error: { code: 'INVALID_CART_ID' } });
    const carts = yield* Carts;
    for (let attempt = 0; attempt < MAX_ATTEMPTS; attempt += 1) {
      const stored = yield* carts.load(id);
      if (stored !== null && stored.id !== id) {
        return yield* new StoreFailed({ cause: `the repository answered cart ${stored.id}` });
      }
      const changed = addItem(stored ?? emptyCart(id), sku, quantity);
      if (!changed.ok) return yield* new CartRefused({ error: changed.error });
      const saved = yield* carts.save(changed.value);
      if (saved.status === 'saved') return saved.cart;
    }
    return yield* new CartRefused({ error: { code: 'CONFLICT' } });
  });
