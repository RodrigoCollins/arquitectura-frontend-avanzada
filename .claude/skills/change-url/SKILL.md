---
name: change-url
description: Changes the workspace URL of the page builder (apps/web/src/workspace-view/workspace-url.ts, built on @afa/url-state) without breaking a link anyone shared: a new version with a typed migration, the released snapshot and pinned links appended, never edited, following "Changing a URL" and "The URL as a contract" in AGENTS.md. Use when asked to add, rename or remove a query parameter of the workspace, to change what a value means, or to put more of the view in the URL.
---

# Change a URL

The golden path is "Changing a URL" in `AGENTS.md`; this skill is its checklist. A released
version is never edited, and a pinned link never changes its meaning: a change that needs either
is a product question for a person (who holds those links?), not a step of this skill. Run each
test red before making it green.

## Inputs

- The change, in terms of the view: what a link opens that it did not, or opens differently.
- Whether old links keep their meaning (they must) and what each old value maps to.
- Whether the change needs a new version at all: a new optional field with a default that no old
  link holds still changes the released description, so it is a new version too.

## Steps

1. Write the test first in `workspace-url.test.ts`: the view of a link of the new version, and
   the view of an old link read through the migration.
2. Define `<name>V<n+1>` with `defineUrlVersion({ version: n + 1, fields, migrate: { from:
   <name>V<n>, up } })`. Map every old state, the defaults included, to a new one: the empty
   query keeps its meaning (`DEFAULTS_DRIFT` otherwise). Give a new meaning a new key; never bring
   back a key an earlier version dropped. Choose kinds that do not freeze what changes often (a
   `token` of ids, not a `choice` of today's ids).
3. Point `workspaceUrl` at it and append its `codec.describe()` entry to `RELEASED` in
   `apps/web/src/workspace-view/__testing__/released.ts`. Append, never edit.
4. Update `viewOf`, `withPanel` and `withBlockToggled`. The components (`PanelTabs`,
   `BlockSelect`) read a `WorkspaceView` and must not change.
5. Append links of the new version to `LINKS`, with the view each opens.
6. Run `npm run measure:routes` (the codec ships on every route; the budget is in
   `apps/web/src/route-budgets.contract.test.ts`) and `npm run verify`; delete `apps/web/.next`
   after.

## Done when

- `workspace-url.contract.test.ts` passes: every released version unchanged, the new one
  released, every pinned link with its view, the properties green.
- No module outside `workspace-url.ts` names a query key or a version.
