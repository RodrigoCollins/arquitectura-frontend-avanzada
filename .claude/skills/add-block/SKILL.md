---
name: add-block
description: Adds a new block type to the @afa/registry page-builder registry and its React view, with a cached server loader when it needs data, test first, following the golden paths in AGENTS.md. Use when asked to add, create or register a block (for example "add a faq block"), or to make a block load data.
---

# Add a block

The golden path is "Adding a block" in `AGENTS.md`; this skill is its checklist. Run each test
red before making it green.

## Inputs

- The block type, kebab-case (`faq`, `logo-cloud`), at most 58 characters. It is the directory
  name and the tool name (`block_<type>`, at most 64).
- What an editor or a model fills in: the props, their limits, which are optional.
- Whether it needs data beyond its props (products, prices, a feed): then it gets a loader.
- Whether any part is interactive: that part, and only that part, is a client island.

## Steps

1. Create `packages/registry/src/blocks/<type>/index.ts` exporting
   `export const <camelType> = defineBlock({ type: '<type>', version: 1, schema, description, summary })`,
   where `summary` returns one line of text (never `component`: deprecated, ADR-0005).
   Model it on `blocks/hero/index.ts`.
2. Write `packages/registry/src/blocks/<type>/<type>.test.ts` first, modelled on
   `blocks/hero/hero.test.ts`: one valid case resolves to `{ ok: true, migratedFrom: null }`;
   each limit falls back with `invalid-props` and the issue path.
3. Write the zod schema with real limits (`min`, `max`, formats). Use `.default()` when a stored
   document may omit a field: the summary and the view then see it as required. Avoid types JSON Schema
   cannot express (`z.date()`, `z.bigint()`, `z.custom()`): the tool catalog would skip the block.
   Validate and set defaults only: no `.transform()` or coercion that changes a value's type.
   Resolution must be idempotent (a resolved block is resolved again when it is stored back), so
   the output props must be valid input of the same schema.
   Write `description` for a model: what the block is for and when to use it. An empty one fails
   the contract test (step 3).
4. Register the definition in `createRegistry([...])` in `packages/registry/src/blocks/index.ts`.
5. Add an arbitrary of valid input props for the block to `VALID_PROPS` in
   `packages/registry/src/__testing__/valid-props.ts`. A missing one fails the contract test
   (step 5).
6. Write the view test in `packages/blocks-react/src/views.test.tsx`, then the view:
   `packages/blocks-react/src/<type>.tsx`, a Server Component typed `BlockView<typeof <block>>`,
   added to `exampleViews` in `packages/blocks-react/src/index.ts`. Markup and class names only;
   the app's `globals.css` styles them with the tokens of `apps/web/src/styles/tokens.css`.
7. Only if the block needs data, follow "Adding a loader to a block" in `AGENTS.md`:
   - Write `<type>/<type>.load.test.ts` first with a fake port (the contract test fails without
     it).
   - Add `load: async (props, context: { readonly <port>: <Port> }) => data` and
     `cache: { tags: (props) => ['<entity>:<id>', ...], life: 'hours' }`. Data is plain and
     serializable; tags never start with `block:` (the renderer adds `block:<id>`).
   - A new port: its interface beside the block, an adapter under `apps/web/src/`, and an entry in
     `loadContext` (`apps/web/src/page-builder/registry.ts`); `npm run typecheck` names it if
     forgotten.
8. Only if part of it is interactive: a `'use client'` component in `packages/blocks-react/src/`
   that takes plain props and imports nothing from the server (a `'use server'` Server Action is
   the exception), added to `CLIENT_ISLANDS` in `apps/web/src/client-boundary.contract.test.ts`.
9. Run `npm run verify` until green (it ends with `next build`).

## Done when

- `blocks.contract.test.ts` passes (it names the forgotten step otherwise).
- `toToolDefinitions(exampleRegistry).skipped` is empty (`tool-definition.test.ts`).
- `views.test.tsx`, `client-boundary.contract.test.ts` and `cache-tags.contract.test.ts` pass.
- No `any`, no hand-written props interface, no edit to a published version, no type-changing
  transform in the schema.

For a new version of an existing block, follow "Adding a block version" in `AGENTS.md` instead.
