---
name: add-plugin
description: Adds a plugin to the page builder (a page action, a block toolbar button or a sidebar panel) with definePlugin from @afa/plugins, test first, enabled per route so that it ships only with the routes that enable it, following "Adding a plugin" in AGENTS.md. Use when asked to add, create or enable a plugin or an extension (for example "add a print action" or "add a SEO panel to the sidebar"), or to add a slot to the page builder.
---

# Add a plugin

The golden path is "Adding a plugin" in `AGENTS.md`; this skill is its checklist. Run each test
red before making it green.

## Inputs

- The plugin id, kebab-case, at most 64 characters (`print`, `seo-panel`). It is the directory
  name under `apps/web/src/plugins/`.
- The slot it fills: `page.actions`, `block.toolbar` or `sidebar.panels` (declared in
  `apps/web/src/plugin-host/slots.ts`). A new extension point is a new slot (step 3).
- Whether any part is interactive: that part, and only that part, is a client island.
- Which routes enable it. A route that does not enable it must not ship it.

## Steps

1. Create `apps/web/src/plugins/<id>/index.tsx` exporting
   `export const <camelId> = definePlugin({ id: '<id>', description, slots: { ... } })`. Model it
   on `plugins/outline/index.tsx` (server only) or `plugins/notes/index.tsx` (with an island).
2. Write `apps/web/src/plugins/<id>/<id>.test.tsx` first: build `createPluginHost([plugin])`,
   call `host.render('<slot>', props)` and assert on `renderToStaticMarkup(outcome.node)`. Cover
   `when` both ways if the plugin has one (see `edit-in-cms.test.tsx`).
3. Write the contribution. `render` receives exactly the slot's props and may be async: do the
   async work in `render` and return markup, never an async component. Use `order` only to move
   it before (negative) or after (positive) the others; ties follow the plugin id. A
   `sidebar.panels` contribution needs its tab `label`. If the page builder lacks the slot, add
   it to `Slots` in `plugin-host/slots.ts` and render it with `slotItems` where it belongs
   (`page-builder/page-renderer.tsx` or `page-builder/block-slot.tsx`).
4. Only if part of it is interactive: a `'use client'` component in the plugin's directory that
   takes plain props (strings, numbers) and imports nothing from the server; it catches its own
   event-handler errors (an error boundary does not). Add it to `CLIENT_ISLANDS` in
   `apps/web/src/client-boundary.contract.test.ts`.
5. Add the plugin to `pluginCatalog` in `apps/web/src/plugins/catalog.ts`.
6. Enable it on each route that should have it: add it to `createPluginHost([...])` in
   `apps/web/src/app/<route>/plugins.ts`. Never import a plugin from any other module.
7. Style it in `apps/web/src/styles/globals.css` with the design tokens (`var(--…)` of
   `packages/tokens/generated/tokens.css`; a new value is a token first, see the `add-token`
   skill), then run `npm run verify` until green (it ends with `next build`); delete
   `apps/web/.next` after.

## Done when

- `plugins.contract.test.ts` and `bundle.contract.test.ts` pass (they name the forgotten step).
- `client-boundary.contract.test.ts` passes, with any new island listed.
- `npm run typecheck` passes: the contribution matches its slot (`slots.test-d.ts` shows the
  errors a wrong slot or wrong props give).
- A route that does not enable the plugin does not reach any module of its directory.
