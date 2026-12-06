---
id: ADR-0001
title: Record architecture decisions next to the guards that hold them
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - tooling/adr.contract.test.ts
---

# ADR-0001. Record architecture decisions next to the guards that hold them

## Context

By chapter 15 the repository holds more than thirty guards (`GUARDS` in `tooling/guards.ts`):
tests whose subject is the code base. Each says what it protects, and AGENTS.md says how to
follow the rule. Neither says why the rule exists, who decided it, what was weighed against it,
or when it should be revisited. That lived in commit messages and in the book: a reader, a new
team member or an agent that wants to change a rule finds the guard and not the decision.

A decision record that lives in a wiki drifts from the code: nothing fails when the guard it
describes is deleted, or when a guard appears that no decision explains.

## Decision

Decisions are Markdown files in `docs/adr/`, numbered `NNNN-<slug>.md` with no gaps, each with
a front matter (`id`, `title`, `status`, `date`, `owner`, `guards`, and `supersedes` or
`superseded-by` when one replaces another) and the sections Context, Decision and Consequences.

The record and the guard name each other: the record lists its guards, and each guard's row in
`GUARDS` lists the records it holds (`adrs`). `tooling/adr.contract.test.ts` fails when the two
lists disagree, when an accepted record names no guard (a decision nothing holds is a wish:
it stays `proposed`), when a guard links a superseded record, and when any file mentions an
`ADR-NNNN` that does not exist.

A record is never rewritten to say something else: a new decision supersedes it.

## Consequences

- Changing a rule's data (`LAYERS`, a `CoreRule`, `ROUTE_BUDGETS`) now has a place for the why,
  and the reviewer has a file to read. The commit still carries the measurement.
- Most guards predate this record and link no decision. Writing thirty records in a day would
  produce thirty summaries of commit messages. The two decisions that guard the most code
  (ADR-0002, ADR-0003) are written first, and the count of guards with no record is a metric of
  `tooling/fitness.ts` (`guards-without-adr`), held by the ratchet: it may only go down, so a new
  guard links a record, and an old one gets its record when someone next changes its rule.
- The owner is a person, not a team: someone to ask, and someone who can say no.
