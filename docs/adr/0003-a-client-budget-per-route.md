---
id: ADR-0003
title: Each route has a budget of client code, in minified bytes of the app's own code
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - apps/web/src/route-budgets.contract.test.ts
---

# ADR-0003. Each route has a budget of client code, in minified bytes of the app's own code

Written in chapter 16, for a decision taken in chapter 8 (`270be65`).

## Context

Every island, every module an island imports and every library it pulls in ships to each
visitor of the route. Nobody decides that a page grows by 5 KB: it grows one import at a time,
each reasonable on its own.

## Decision

`apps/web/src/route-budgets.contract.test.ts` gives every route a ceiling (`ROUTE_BUDGETS`):
the `'use client'` modules its layouts and page reach, bundled by Rolldown, minified for
production, with React and Next.js outside (they move with the framework, not with the team's
decisions). The failure names the five heaviest modules. The first budgets were 16,384 B for `/`
and `/care`, where the home shipped 9,369 B.

A budget moves with its measurement and its reason. Chapter 8 asked for its own commit; from
chapter 13 a budget may leave at most `MAX_ROOM` above what the route ships
(`tooling/budget-ratchet.ts`), so a raise lands in the change that needs it. From chapter 16
every change is a line of `apps/web/src/route-budgets.ledger.ts`, the budgets are its last lines,
and a change that leaves a budget more than `MAX_DRIFT` above the last one a record accepted
cites a record of its own (ADR-0006 is the first).

## Consequences

- The numbers are the app's code under a production minifier, comparable between commits, not
  the bytes a visitor downloads (that is `PERFORMANCE_BUDGETS`, chapter 14).
- A budget counts what a route can load, lazily included: moving an island behind `import()`
  does not lower it.
- Chapter 8 predicted the failure mode: a budget raised in the same change that breaks it, a
  little each time, until it means nothing.
