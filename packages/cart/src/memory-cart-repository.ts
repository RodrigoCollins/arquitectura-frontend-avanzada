import { type Cart, cartOf, nextVersion } from './cart';
import type { CartRepository } from './ports';

/**
 * Carts in a `Map`, in the memory of one process: the fake of the tests and the store of the demo
 * server. The check of the version and the write run with no `await` between them, so in one
 * JavaScript thread a save is atomic; several server instances would each keep their own carts.
 */
export function memoryCartRepository(): CartRepository {
  const carts = new Map<string, Cart>();
  return {
    async load(id) {
      return carts.get(id) ?? null;
    },
    async save(cart) {
      const stored = carts.get(cart.id)?.version ?? 0;
      if (cart.version !== stored) return { status: 'conflict' };
      const next = cartOf(cart.id, nextVersion(stored), cart.lines);
      carts.set(cart.id, next);
      return { status: 'saved', cart: next };
    },
  };
}
