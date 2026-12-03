import type { Cart } from '@afa/cart';
import { Effect } from 'effect';
import { describe, expectTypeOf, it } from 'vitest';
import { addToCart, type CartRefused, type Carts, type StoreFailed } from './effect-cart';

describe('the types of the Effect composition', () => {
  it('carries the success, both kinds of failure and the service it needs', () => {
    expectTypeOf(addToCart('c-1', 'MUG-2', 1)).toEqualTypeOf<
      Effect.Effect<Cart, CartRefused | StoreFailed, Carts>
    >();
  });

  it('does not run until every service is provided', () => {
    // @ts-expect-error Carts is not provided: runPromise takes an effect that needs nothing
    Effect.runPromise(addToCart('c-1', 'MUG-2', 1));
  });
});
