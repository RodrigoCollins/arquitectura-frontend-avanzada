---
name: add-package
description: Adds a package (or an app) to the npm workspace of this repository, with a manifest whose exports name every public subpath, a row in the layers of tooling/architecture.ts and every import declared, following "Adding a package" and "Workspace boundaries" in AGENTS.md. Use when asked to extract code into its own package, to add an app, or when an import between packages fails the workspace contract.
---

# Add a package

The golden path is "Adding a package" in `AGENTS.md`; this skill is its checklist. The layers are
an architecture decision: a package that fits no layer, or an import the layers forbid, is a
question for a person, never a row added to make the contract pass.

## Inputs

- What the package holds and who imports it: that decides its layer (`core`, `view`,
  `comparison`, `app`) in `tooling/architecture.ts`.
- Its public subpaths: each becomes a key of `exports` (`"."`, `"./testing"`). Anything else is
  private.
- What it imports at run time (`dependencies`, or `peerDependencies` for `react`) and only in tests
  (`devDependencies`). Exact versions, checked with `npm view <pkg> version`.

## Steps

1. Write `packages/<name>/package.json` (`apps/<name>/` for an app): `"name": "@afa/<name>"`,
   `"private": true`, `"type": "module"`, `"license": "MIT"`, the `exports` map, the
   dependencies. Run `npm install` to link it.
2. Add its row to `LAYERS` in `tooling/architecture.ts`. Run `npm test -- tooling` and read the
   workspace contract: it names a missing layer, an undeclared import, a private import, a cycle
   or an import against the layers.
3. Write the code test first. Import other packages by name and an exported subpath only, never
   by a relative path into them.
4. If its core must stay framework-free, add `src/boundaries.contract.test.ts` (see "Core
   boundaries").
5. If the web app imports it from a `'use client'` module, run `npm run measure:routes`: the
   route budgets count its bytes.
6. Run `npm run verify` until green; delete `apps/web/.next` after.

## Done when

- `tooling/workspace.contract.test.ts` passes with no change to `MAY_DEPEND_ON`.
- Every route is still within its budget in `apps/web/src/route-budgets.contract.test.ts`.
