---
name: add-remote
description: Adds a block to a Module Federation 2 remote of the page builder (apps/<name>-remote, exposed as ./blocks-v1), or a new remote app that contributes blocks in its own namespace, test first with the registry's block contract (@afa/registry/testing), following "Remotes (Module Federation 2)", "Adding a remote block" and "Adding a remote" in AGENTS.md. Use when another team's blocks must reach the registry without a deploy of the web app.
---

# Add a remote block, or a remote

The golden paths are "Adding a remote block" and "Adding a remote" in `AGENTS.md`; this skill is
their checklist. The contract between host and remote does not change here: a block that needs a
loader, a shared module the host does not provide or a change to `./blocks-v1` is a design
question for a person (a new expose, `./blocks-v2`), not a step of this skill. Run each test red
before making it green.

## Inputs

- The remote: an existing one (`apps/reviews-remote`) or a new team's app.
- The block type, inside the remote's namespace: `<remote>-<name>` (`reviews-summary`).
- The props, as a schema that validates and sets defaults and never transforms (the rules of
  "Adding a block"), and a description written for a model.

## Steps for a block

1. Write `src/blocks/<type>/<type>.test.ts` first: valid props resolve, each invalid case falls
   back with `invalid-props` and its issue path.
2. Write `src/blocks/<type>/index.ts` with `defineBlock({ type, version: 1, schema,
   description })`, no `load`. Write `view.test.tsx`, then `view.tsx`: a Server Component that
   takes `{ props }`, with the host's classes only.
3. Add its examples to `EXAMPLES` in `src/__testing__/examples.ts` (an arbitrary per version,
   invalid examples of the latest).
4. Add the definition to `blocks` and the view to `views` in `src/blocks-v1.ts`.
5. Run `npm run verify` and `npm run measure:remote`: the budget of `build.contract.test.ts`
   holds, no loaded file carries React.

## Steps for a remote

1. "Adding a package" for `apps/<name>-remote` (layer `app`, exact versions, a build config at
   its root), with a `vite.config.ts` like the reviews remote's.
2. Copy `remote.contract.test.ts` and `build.contract.test.ts`; add blocks as above.
3. Add `{ name: '<name>' }` to `REMOTES` in `apps/web/src/remotes/remotes.ts`, build the remote
   before the web app in the root `build` script, and set `AFA_REMOTE_<NAME>` where it runs.

## Done when

- The remote's contract and build tests pass in its own package.
- `remote-content.contract.test.ts` of the web app resolves every stored block of the namespace.
- `npm run verify` is green; the home page shows the block in development, and a missing remote
  shows a `remote-unavailable` note instead of a broken page.
