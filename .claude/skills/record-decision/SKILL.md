---
name: record-decision
description: Writes an architecture decision record in docs/adr/ and links it to the guards that hold it in GUARDS of tooling/guards.ts, or changes a route budget with a line of apps/web/src/route-budgets.ledger.ts, following "Recording a decision", "Decision records" and "Changing a route budget" in AGENTS.md. Use when a rule's data changes (LAYERS, a budget, a threshold, a guard), when a budget must go up, or when a test says "Forgotten: step 3 of \"Recording a decision\"" or "Forgotten: step 3 of \"Changing a route budget\"".
---

# Record a decision

The golden paths are "Recording a decision" and "Changing a route budget" in `AGENTS.md`; this
skill is their checklist. A decision has an owner, a person; an agent drafts the record and the
owner accepts it in review (`.github/CODEOWNERS`). Never edit an accepted record to say something
else: supersede it.

## Inputs

- What forces the decision, with numbers (`npm run measure:routes`, `npm run fitness`).
- The guard that holds it, or the guard to add (`add-guard` skill).
- For a budget: the route, the bytes with the change, and the reason.

## Steps

1. Write `docs/adr/<next number>-<slug>.md`: front matter (`id`, `title`, `status`, `date`,
   `owner`, `guards`) and the sections Context, Decision, Consequences. A record that replaces
   another says `supersedes:`, and the old one becomes `status: superseded` with
   `superseded-by:`.
2. Add the record's id to `adrs` of each guard it names in `GUARDS` (`tooling/guards.ts`); a guard
   that had none lowers `guards-without-adr` in `tooling/ratchet.json` by one.
3. For a budget: append a line to `ROUTE_BUDGET_LEDGER` (never edit one). Past `MAX_DRIFT` above
   the last budget a record accepted, cite the record as `adr` on the line.
4. Run `npm test`, then `npm run verify`.

## Done when

- `tooling/adr.contract.test.ts` and `apps/web/src/route-budgets.contract.test.ts` pass.
- `npm run review -- origin/main` lists the record and the ledger line under Decisions.
