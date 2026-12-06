---
id: ADR-0007
title: The owner reviews the decisions; the guards and the tests review the code
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - tooling/review-map.contract.test.ts
---

# ADR-0007. The owner reviews the decisions; the guards and the tests review the code

## Context

This repository was written by agents, one chapter each, often four at a time, under one
`AGENTS.md`, a dozen skills and more than forty guards. A change is hundreds of lines across
a dozen files. Reading every line of every change does not scale with the number of agents, and it is
not where a review is worth the most: a guard already fails on a forgotten step, a broken
boundary or a budget the code outgrew.

What no guard can check is whether a rule is the right rule: a row of `LAYERS`, a budget, a
threshold, a line of `AGENTS.md` that every agent will follow from the next run on. Those are a
few files, and a change that touches one changes what every later change is held to.

## Decision

`DECISIONS` in `tooling/review-map.ts` lists those files and folders, and `.github/CODEOWNERS`
gives each one the owner as its reviewer; `tooling/review-map.contract.test.ts` holds the two
lists to each other. `npm run review -- <base>` prints a change as a reviewer should read it:
the decisions first, then the guards it touches, then the code, and how each count of the
ratchet moved (a count that went up is flagged).

An agent may change a decision file, as anyone may. It is never the last word on one: the
owner's review is.

## Consequences

- The review of an agent's change starts at its decisions, which are usually zero to three
  files, and then reads the guards it touched: a guard that changes in the same change as the
  code it guards is the first place to look for a rule bent to make a test pass.
- CODEOWNERS is enforced only with the branch rule "Require review from Code Owners"; without
  it, it only requests the review.
- The list is a decision too: it is in `DECISIONS`, through `.github/`.
