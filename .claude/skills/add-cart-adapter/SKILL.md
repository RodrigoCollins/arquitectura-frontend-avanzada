---
name: add-cart-adapter
description: Adds an adapter for a port of the cart domain (@afa/cart): a CartRepository over a new store (a database, IndexedDB, a session cookie) or a PriceList over a new catalog, test first with the port's contract suite from @afa/cart/testing, wired only in its runtime's composition root, following "Adding a cart adapter" and "The cart (hexagonal core)" in AGENTS.md. Use when asked to store carts somewhere new, to price carts from another catalog, or to run the cart in a new runtime.
---

# Add a cart adapter

The golden path is "Adding a cart adapter" in `AGENTS.md`; this skill is its checklist. The
domain does not change: an adapter that needs a change in `packages/cart` is a design question for
a person, not a step of this skill. Run each test red before making it green.

## Inputs

- The port: `CartRepository` (where carts are kept) or `PriceList` (what the catalog charges).
- The runtime: the Next.js server (`apps/web/src/cart/server-cart.ts`), the browser
  (`apps/web/src/cart/browser-cart.tsx`), the edge (`apps/cart-api/src/worker.ts`), or a new one
  with its own composition root.
- The store's interface, as small as the adapter needs (`StorageLike`, `KeyValueStore`): the
  adapter takes it as a parameter, never reaches for a global.
- What the store can do about concurrency: a conditional write (atomic `save`) or not (say so in
  the adapter's JSDoc, as `kvCartRepository` does).

## Steps

1. Write `<adapter>.test.ts` in the runtime's folder first. Call
   `cartRepositoryContract('<adapter>', () => <a new, empty adapter>)` or
   `priceListContract('<adapter>', (prices) => <an adapter whose store holds prices>)`, then add
   the cases only this store has: a record that is not JSON, of another shape or with invalid
   lines reads as `null`; a write the store refuses rejects.
2. Write `export function <adapter>(store): CartRepository {` (or `: PriceList {`). Read every
   stored record as untrusted: `JSON.parse` in a `try`, then `linesFrom` for the lines and
   `Number.isSafeInteger` for the version, and build the cart with `cartOf`. In `save`, compare
   `cart.version` with the stored version (0 when none) and write `version + 1` only when they
   are equal; otherwise answer `{ status: 'conflict' }` and write nothing.
3. Import `@afa/cart` and the store's interface only. In `apps/cart-api`, nothing else compiles:
   its `tsconfig.json` has no Node types.
4. Wire it in the runtime's composition root, and nowhere else.
5. Run `npm run verify` until green; delete `apps/web/.next` after.

## Done when

- `adapters.contract.test.ts` passes: the adapter's test runs its port's contract suite.
- The adapter's own cases pass: unreadable records, refused writes.
- No module outside the composition root imports the adapter.
