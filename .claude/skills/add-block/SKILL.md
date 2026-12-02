---
name: add-block
description: Adds a new block type to the @afa/registry page-builder registry, test first, following the golden path in AGENTS.md. Use when asked to add, create or register a block (for example "add a faq block") in packages/registry.
---

# Add a block

The golden path is "Adding a block" in `AGENTS.md`; this skill is its checklist. Run each test
red before making it green.

## Inputs

- The block type, kebab-case (`faq`, `logo-cloud`). It is the directory name and the tool name
  (`block_<type>`).
- What an editor or a model fills in: the props, their limits, which are optional.

## Steps

1. Create `packages/registry/src/blocks/<type>/index.ts` exporting
   `export const <camelType> = defineBlock({ type: '<type>', version: 1, schema, description, component })`.
   Model it on `blocks/hero/index.ts`.
2. Write `packages/registry/src/blocks/<type>/<type>.test.ts` first, modelled on
   `blocks/hero/hero.test.ts`: one valid case resolves to `{ ok: true, migratedFrom: null }`;
   each limit falls back with `invalid-props` and the issue path.
3. Write the zod schema with real limits (`min`, `max`, formats). Use `.default()` when a stored
   document may omit a field: the component then sees it as required. Avoid types JSON Schema
   cannot express (`z.date()`, `z.bigint()`, `z.custom()`): the tool catalog would skip the block.
4. Write `description` for a model: what the block is for and when to use it.
5. Register the definition in `createRegistry([...])` in `packages/registry/src/blocks/index.ts`.
6. Add an arbitrary for the block to `validBlock` in
   `packages/registry/src/registry.property.test.ts`.
7. Run `npm run verify` until green.

## Done when

- `blocks.contract.test.ts` passes (it names the forgotten step otherwise).
- `toToolDefinitions(exampleRegistry).skipped` is empty (`tool-definition.test.ts`).
- No `any`, no hand-written props interface, no edit to a published version.

For a new version of an existing block, follow "Adding a block version" in `AGENTS.md` instead.
