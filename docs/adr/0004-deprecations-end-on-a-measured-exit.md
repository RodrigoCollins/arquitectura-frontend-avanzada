---
id: ADR-0004
title: A deprecation is an expand and contract migration with a measured exit
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - tooling/fitness.contract.test.ts
---

# ADR-0004. A deprecation is an expand and contract migration with a measured exit

## Context

Chapter 5 renamed `color.select-ink` to `color.on-select` the right way: a compatibility alias, a
warning on every use, a codemod that rewrote them. The alias said it would be "Removed in the
next major version". This repository has no major versions, so nothing would ever remove it:
the last step of the migration had no trigger. Every codebase holds deprecations like this one,
finished in the code and never closed, each a second way to do one thing.

A published API also has callers that no search of the repository finds: a remote deployed by
another team against an older registry, a block stored months ago, a link in a ticket.

## Decision

An API changes by expand and contract (AGENTS.md, "Evolving an API"):

1. Expand: the new path beside the old one, the old one `@deprecated` with its replacement.
2. Count: a metric in `METRICS` of `tooling/fitness.ts` finds every use of the old path in the
   repository, and `tooling/ratchet.json` holds the most it may be. The count only goes down.
3. Migrate: a codemod for what can be proven from the source, built on the metric's finder, then
   the rest by hand.
4. Report: where a caller outside the repository can use the old path, the run time reports each
   use (a log line now, a span with chapter 15's tracer).
5. Contract: when the count is 0 and the metric's exit holds, the old path, its metric and its
   ratchet line go in one commit.

Every metric names an exit that anyone can check. "In the next major version" is not one:
`fitness.contract.test.ts` refuses it.

## Consequences

- A deprecation has an end that a test can see coming: the count reaching 0 is a failure
  (`ratchetFindings` asks for the ratchet to be lowered) that someone has to look at.
- The finders know no types (TypeScript 7 ships no stable compiler API). They count every form
  they can see, the ones they cannot prove included, and list those for a person. They do not see
  a value passed through a variable, a spread or reflection: in typed code, the compiler finds
  those once the types contract; in untyped code, only the run-time report does.
- The types can contract before the run time does: what compiles against this repository moves
  at once, what is deployed moves when its reports stop.
- `color.select-ink` closes under this rule: 0 uses under `apps/`, so its alias goes.
