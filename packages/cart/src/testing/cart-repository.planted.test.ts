import { type Cart, cartOf, nextVersion } from '../cart';
import type { CartRepository } from '../ports';
import { cartRepositoryContract } from './cart-repository.contract';

/**
 * The CartRepository suite against four repositories, each with one bug an adapter really gets
 * wrong. `tooling/planted.test.ts` runs this file apart and pins which tests each bug fails; the
 * last one fails none, because the suite checks one caller in sequence (see its comment).
 */

cartRepositoryContract('planted: keeps the last write, whatever its version', () => {
  const carts = new Map<string, Cart>();
  return {
    async load(id) {
      return carts.get(id) ?? null;
    },
    async save(cart) {
      const next = cartOf(cart.id, nextVersion(carts.get(cart.id)?.version ?? 0), cart.lines);
      carts.set(cart.id, next);
      return { status: 'saved', cart: next };
    },
  } satisfies CartRepository;
});

cartRepositoryContract('planted: hands out the object it stores', () => {
  const carts = new Map<string, Cart>();
  return {
    async load(id) {
      return carts.get(id) ?? null;
    },
    async save(cart) {
      const stored = carts.get(cart.id)?.version ?? 0;
      if (cart.version !== stored) return { status: 'conflict' };
      const next = { ...cart, version: nextVersion(stored) };
      carts.set(cart.id, next);
      return { status: 'saved', cart: next };
    },
  } satisfies CartRepository;
});

cartRepositoryContract('planted: keeps carts in a plain object', () => {
  const carts: Record<string, Cart> = {};
  return {
    async load(id) {
      return carts[id] ?? null;
    },
    async save(cart) {
      const stored = carts[cart.id]?.version ?? 0;
      if (cart.version !== stored) return { status: 'conflict' };
      const next = cartOf(cart.id, nextVersion(stored), cart.lines);
      carts[cart.id] = next;
      return { status: 'saved', cart: next };
    },
  } satisfies CartRepository;
});

cartRepositoryContract('planted: awaits between the version check and the write', () => {
  const carts = new Map<string, Cart>();
  return {
    async load(id) {
      return carts.get(id) ?? null;
    },
    async save(cart) {
      const stored = carts.get(cart.id)?.version ?? 0;
      if (cart.version !== stored) return { status: 'conflict' };
      // Another save of the same cart can run here and pass the same check: two writers win.
      await Promise.resolve();
      const next = cartOf(cart.id, nextVersion(stored), cart.lines);
      carts.set(cart.id, next);
      return { status: 'saved', cart: next };
    },
  } satisfies CartRepository;
});
