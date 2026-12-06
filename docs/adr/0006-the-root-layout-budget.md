---
id: ADR-0006
title: The root layout's client code is 32 KiB on / and /care, and the next step is a choice
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - apps/web/src/route-budgets.contract.test.ts
---

# ADR-0006. The root layout's client code is 32 KiB on / and /care, and the next step is a choice

## Context

The budget of `/` went from 16,384 B (chapter 8, ADR-0003) to 20,480 B (chapter 10), 28,672 B
(chapter 11) and 32,768 B (chapter 15), each in a commit with its measurement and its reason, and
each reasonable: the workspace URL (about 9.8 KB on every route), the cart sync in the root
layout (about 5.4 KB), the browser's tracer (about 6 KB). Chapter 8 chose 16 KiB with room for
"the optimistic checkout of chapter 11"; the sum of the raises, a budget twice that size, was
never a decision anyone took. `/care` followed the same steps.

Chapter 13's ratchet made a raise land in the change that needs it, with no more than 6 KiB of
room. It keeps budgets honest about the code; it does not ask whether the code belongs there.

`npm run measure:routes` on the day of this record:

    /      30789 B, 11490 B gzip, 49 modules in the graph, 38 in the bundle
            7850 B before minifying  packages/sync/src/engine.ts
            6910 B before minifying  apps/web/src/cart/browser-sync.ts
            5932 B before minifying  packages/url-state/src/codec.ts

All three heaviest modules ship from the root layout, so every route pays them.

## Decision

32,768 B is the accepted budget of `/` and `/care`: the root layout carries the workspace URL,
the cart sync and the tracer, and each was weighed in its chapter (the OpenTelemetry browser SDK
alone would be 48 KB; XState, 36 KB).

From here a budget may drift `MAX_DRIFT` (10%) above it with a line in the ledger and no record:
up to 36,044 B. Past that, the change cites a record that chooses one of:

- move code out of the root layout, to the routes that use it (the tracer of a route with no
  interaction, the cart sync of a route with no cart);
- split each budget into what a route loads at once and what it loads on demand, as chapter 8
  proposed, so that `import()` lowers a number;
- raise the budget, saying what the visitor gets for it.

## Consequences

- Every change of a route budget is a line of `apps/web/src/route-budgets.ledger.ts`, and the
  budgets are its last lines. The history of a number is in one file, with its owner.
- `/` has 1,979 B of room and `/care` 2,416 B: the next feature in the root layout is the choice
  above, sooner rather than later.
- The record does not make 32 KiB right. It makes it a number someone answers for.
