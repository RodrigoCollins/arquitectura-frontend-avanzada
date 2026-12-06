---
name: evolve-api
description: Changes a published API of this repository (an export of a package, a field of defineBlock, a design token, a stored or linked format) by expand and contract, with a decision record, a migration metric held by the ratchet of tooling/ratchet.json, a codemod and run-time reports for the callers no search finds, following "Evolving an API" in AGENTS.md. Use when asked to rename, replace, deprecate or remove anything another module, a remote, stored content or a link may still use.
---

# Evolve an API

The golden path is "Evolving an API" in `AGENTS.md`; this skill is its checklist. A published API
never changes in one commit: expand, count, migrate, contract. `block-component` (the
`component` of a block definition, ADR-0005) is the worked example: read its commits with
`git log --oneline -- packages/registry/src/define-block.ts tooling/ratchet.json`.

## Inputs

- The old path and the new one, and every kind of caller: modules here, remotes or other
  deployments, stored data, links.
- The exit: a fact anyone can check that says the old path can go (no use here; then no run-time
  report for N days). Never "in the next major version".

## Steps

1. Write the decision record (`record-decision` skill), status `accepted`, its guard
   `tooling/fitness.contract.test.ts`; add the record's id to that guard's `adrs` in `GUARDS`.
2. Expand, test first: the new path beside the old one; the old one `@deprecated`, naming the
   replacement and the record. Where a caller outside the repository can use the old path, report
   each use when it happens (as `deprecatedFieldsOf` and `[remote-deprecated]` do).
3. Count: a metric in `METRICS` of `tooling/fitness.ts` whose `uses` parses the modules (Oxc,
   `rolldown/parseAst`), with the old path's own code and tests as keepers. Add its line to
   `tooling/ratchet.json` at the count `npm run fitness` prints.
4. Migrate: a codemod built on the metric's finder (`npm run codemod -- <name>`), then the uses
   it leaves to a person. Lower the ratchet in each commit that removes uses.
5. Contract: at 0, drop the old path from the types; when the exit holds, from the run time, with
   the metric, its keepers and its ratchet line, in one commit. Until then, the run-time half is
   a line of "Planned" with its exit.
6. Run `npm run verify`.

## Done when

- `npm run fitness` shows the metric at 0, or the metric is gone with the old path.
- `npm run review -- origin/main` shows the ratchet only went down.
