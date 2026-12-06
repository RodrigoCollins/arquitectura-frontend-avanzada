---
name: add-guard
description: Adds an architecture or contract test (a guard) to this repository, with its check as a pure function proven by a planted violation, a failure message that says what to do, its quote in AGENTS.md and its row in GUARDS of tooling/guards.ts, following "Adding a guard" and "Architecture tests" in AGENTS.md. Use when asked to enforce a rule no type expresses (an import, a budget, a registration, a public contract), when a guard is wrong, or when a guard file fails the guard inventory.
---

# Add a guard

The golden path is "Adding a guard" in `AGENTS.md`; this skill is its checklist. A guard holds a
rule of the code base. Weakening one to make a change pass is never the fix: a rule that changed is
an edit of its data (`LAYERS`, a `CoreRule`, a line of the budget ledger) in its own commit, with
the reason and its decision record (`record-decision` skill).

## Inputs

- The rule, in one sentence, and the section of `AGENTS.md` that states it (or the section to add).
- Its kind (`boundary`, `graph`, `registration`, `budget`, `snapshot`, `suite`, `consumer`,
  `characterization`, `meta`): it says what the guard can see and what it cannot.
- One violation to plant, and one look-alike that must stay quiet.

## Steps

1. Write the check as a pure function in `tooling/` (or a package's `testing/` for a suite) and its
   test first: the planted violation fails, the look-alike does not. For a suite, add a
   `*.planted.test.ts` beside it and pin, in `tooling/planted.test.ts`, which test each planted
   bug fails.
2. Write `<name>.contract.test.ts` beside what it guards. The failure message starts with
   `Forgotten:`, names the step or the rule, and lists what it found (file, line, name) through
   `toEqual([])`. If the guard reads a folder, also check that it found something.
3. Quote the message in the step of `AGENTS.md` it enforces.
4. Add its row to `GUARDS` in `tooling/guards.ts`, with the proof of step 1 and, in `adrs`, the
   record of the decision it holds (`record-decision` skill).
5. Run `npm run mutation` if the check is in `stryker.config.mjs` (add it there if it is not), and
   kill each surviving mutant with a planted case or delete the code it shows to be dead.
6. Run `npm run verify` until green; delete `apps/web/.next` and `reports/` after.

## Done when

- `tooling/guards.contract.test.ts` passes: listed, documented, quoted, proven, nothing skipped.
- Removing the rule's code makes its proof fail.
