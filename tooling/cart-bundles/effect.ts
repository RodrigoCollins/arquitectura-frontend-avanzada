import { memoryCartRepository } from '@afa/cart';
import { addToCart, cartsFrom } from '@afa/cart-effect';
import { Effect } from 'effect';

/** The Effect composition: the same adapter, provided as a layer, run by the Effect runtime. */
const carts = cartsFrom(memoryCartRepository());

export const add = (id: string, sku: string, quantity: number) =>
  Effect.runPromise(Effect.result(Effect.provide(addToCart(id, sku, quantity), carts)));
