---
name: add-block
description: Adds a new block type to the @afa/registry page-builder registry, test first, following the golden path in AGENTS.md. Use when asked to add, create or register a block (for example "add a faq block") in packages/registry.
---

# Add a block

The golden path is "Adding a block" in `AGENTS.md`; this skill is its checklist. Run each test
red before making it green.

## Inputs

- The block type, kebab-case (`faq`, `logo-cloud`), at most 58 characters. It is the directory
  name and the tool name (`block_<type>`, at most 64).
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
   Validate and set defaults only: no `.transform()` or coercion that changes a value's type.
   Resolution must be idempotent (a resolved block is resolved again when it is stored back), so
   the output props must be valid input of the same schema.
   Write `description` for a model: what the block is for and when to use it. An empty one fails
   the contract test (step 3).
4. Register the definition in `createRegistry([...])` in `packages/registry/src/blocks/index.ts`.
5. Add an arbitrary of valid input props for the block to `VALID_PROPS` in
   `packages/registry/src/__testing__/valid-props.ts`. A missing one fails the contract test
   (step 5).
6. Run `npm run verify` until green.

## Done when

- `blocks.contract.test.ts` passes (it names the forgotten step otherwise).
- `toToolDefinitions(exampleRegistry).skipped` is empty (`tool-definition.test.ts`).
- No `any`, no hand-written props interface, no edit to a published version, no type-changing
  transform in the schema.

For a new version of an existing block, follow "Adding a block version" in `AGENTS.md` instead.
