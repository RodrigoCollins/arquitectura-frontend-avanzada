---
id: ADR-0002
title: The packages sit in four layers, and only an app composes them
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - tooling/workspace.contract.test.ts
---

# ADR-0002. The packages sit in four layers, and only an app composes them

Written in chapter 16, for a decision taken in chapter 8 (`c6bdb41`, "hold the workspace to its
declared graph and layers").

## Context

An npm workspace hoists every dependency to the root `node_modules`, so any package can import
any other, and a deep import (`../../packages/cart/src/cart`) works until the day it breaks. The
packages had been written to be framework-free cores, React views over them and apps that wire
both, but nothing held that shape.

## Decision

`tooling/architecture.ts` places each package in a layer (`LAYERS`): `core` imports no workspace
package, `view` imports `core`, `comparison` imports `core`, and `app` imports `core` and `view`.
Nothing imports an app. Type-only imports count: they couple the packages as much as values.
`tooling/workspace.contract.test.ts` holds the modules to it, together with declared
dependencies, exports only and no cycles.

Changing a row of `LAYERS` or `MAY_DEPEND_ON` is a decision of its own: its own commit, with the
reason in the message, and a record that supersedes this one when the shape changes.

## Consequences

- A new package fails the contract until it has a row: placing it is a question for a person.
- The cores (registry, plugins, server-functions, tokens, cart, federation, url-state, sync,
  agent and, from chapter 15, telemetry) can be taken by any app or runtime: none of them imports another workspace package.
- The layers say what may depend on what, not why a package belongs to its layer. That is in
  each package's `boundaries.contract.test.ts` (AGENTS.md, "Core boundaries").
