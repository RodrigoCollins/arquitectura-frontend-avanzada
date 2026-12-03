---
name: add-cache-scope
description: Adds a 'use cache' scope, a cache tag family or a mutation that expires tags to the page builder (apps/web/src/cache/), following "Cache tags", "Adding a cache scope" and "Performance budgets" in AGENTS.md. Use when asked to cache a function or a component, to add a tag, to invalidate data from a webhook or a Server Action, or to change how long something is cached.
---

# Add a cache scope

The golden path is "Adding a cache scope" in `AGENTS.md`; this skill is its checklist. A tag is
an API: who owns the data owns its invalidation. Run each test red before making it green.

## Inputs

- What the entry holds, and which data it read: each piece of data is a tag family.
- What changes that data, and whether the one who changes it must read the change at once
  (a Server Action: `now`) or may let visitors see the old entry meanwhile (a webhook:
  `in-background`).
- What the entry depends on: its parameters are its key, shared by every visitor.

## Steps

1. Add the row to `CACHE_SCOPES` in `apps/web/src/cache/scopes.ts`: file, directive, key,
   families. Then write the scope: `'use cache'`, one `cacheLife`, `tagScope('<name>', ...)`.
2. Keep visitor data out of a shared scope: read `cookies()`, `headers()` and the cart outside
   it, and never pass them in. If an entry must hold one visitor's data, ask a person before
   reaching for `'use cache: private'`.
3. A new family: a row of `TAG_FAMILIES` with what it covers and its owner, and a builder in
   `tags`. Each family a scope carries is expired by a mutation, or says why not.
4. A new mutation: a row of `INVALIDATIONS` and `expire('<name>', tag)` in that module. A Route
   Handler expires `in-background`; `updateTag` throws outside a Server Action.
5. Choose a life that keeps the entry in the App Shell (`placementOf` in `life.ts`).
6. Run `npm run verify`, which ends with `npm run check:shell`; delete `apps/web/.next` after.

## Done when

- `cache.contract.test.ts`, `invalidations.test.ts` and `performance.contract.test.ts` pass, and
  `next-cache.test-d.ts` still type-checks.
- `npm run check:shell` lists the route's new tags with no finding.
