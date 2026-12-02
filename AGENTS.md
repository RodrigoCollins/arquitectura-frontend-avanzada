# AGENTS.md

Single source of instructions for every coding agent in this repository. `CLAUDE.md`,
`.github/copilot-instructions.md` and `.cursor/rules/agents.mdc` only point here: edit this file,
never the adapters.

This is the companion code of the book *Arquitectura frontend avanzada*. One system grows chapter
by chapter: a typed page builder whose block registry serves a CMS, experiments and an LLM. The
book excerpts this code, so a change here is a change to the book: keep it small, typed and tested.

## Stack

- Node 24 (`.nvmrc`), npm workspaces: `packages/*`.
- TypeScript 7, strict, with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
  `verbatimModuleSyntax`. Packages export their TypeScript sources; there is no build step yet.
- Vitest 5: behaviour tests (`*.test.ts`) and type tests (`*.test-d.ts`, `expectTypeOf`), run
  together by `npm test`. fast-check for property tests.
- Biome for lint and format.
- `packages/registry` (`@afa/registry`, chapter 2): `defineBlock`, `createRegistry`,
  `resolveBlock`/`resolvePage`, `toToolDefinitions`. Its core depends only on the
  `@standard-schema/spec` types; zod (and valibot in one test) appear only in blocks and tests.

## Commands

Run from the repository root:

- `npm ci`: install exactly what the lockfile says.
- `npm run lint`: Biome lint and format check (`npm run lint:fix` writes the fixes).
- `npm run typecheck`: `tsc --noEmit` over every package.
- `npm test`: Vitest, behaviour and type tests.
- `npm run verify`: all of the above, cheapest first. CI runs exactly this. Run it before every
  commit.

## Rules

- No `any` (Biome `noExplicitAny` is an error). Erase types with `never` parameters or `unknown`,
  and keep each unavoidable cast in one place with a comment that says why it is sound.
- `resolveBlock` and `resolvePage` never throw or reject: every failure is a `FallbackBlock` with a
  `reason`. The input is untrusted down to its getters: every read of it is guarded (a throwing
  getter or proxy trap is `malformed`, or `threw` at stage `read`), and
  `registry.property.test.ts` generates such input. Definition errors (`defineBlock`,
  `createRegistry`) throw at module load, on purpose.
- A published block version is never edited. Change a block by adding a version with a migration.
- Block schemas validate and set defaults; they never transform a value into another type (no
  string to `Date`, no string to number, no `.transform()` that reshapes). Resolution must be
  idempotent: a resolved block is stored again, sent back by an editor or resolved twice, so its
  output props must be valid input of the same schema. A type-changing transform breaks that, and
  it cannot be expressed in the input JSON Schema the model is given as the tool.
- Code, identifiers and comments in English. Conventional commits.
- Pin dependency versions exactly, and only versions checked with `npm view <pkg> version`.

## Adding a block

Strict TDD: write each test first and watch it fail. The contract tests in
`packages/registry/src/blocks/blocks.contract.test.ts` name the step you forgot.

1. Create `packages/registry/src/blocks/<type>/`, named exactly as the block type (kebab-case),
   with an `index.ts` that exports the `defineBlock` result.
   Forgotten: the contract test fails with `Forgotten: step 1 of "Adding a block"`, naming the
   directory without `index.ts`, or the registered type without a directory.
2. Write `<type>/<type>.test.ts` first: valid props resolve; each invalid case falls back with
   `invalid-props` and the issue path.
   Forgotten: the contract test fails with `Forgotten: step 2 of "Adding a block"`.
3. Write the schema and `defineBlock({ type, version: 1, schema, description, component })`. The
   component props are inferred from the schema output; never write a props interface by hand.
   The type has at most 58 characters, so its tool name `block_<type>` fits the 64 that LLM APIs
   allow (`defineBlock` throws `INVALID_TYPE` otherwise). The `description` becomes the LLM tool
   description, so write it for a model.
   Forgotten: a registered block without a non-empty `description` fails the contract test with
   `Forgotten: step 3 of "Adding a block"`, naming the block.
4. Add the definition to `createRegistry([...])` in `packages/registry/src/blocks/index.ts`.
   Forgotten: the contract test fails with `Forgotten: step 4 of "Adding a block"`, naming the
   directory.
5. Add an arbitrary of valid input props for the block to `VALID_PROPS` in
   `packages/registry/src/__testing__/valid-props.ts`. The property tests
   (`registry.property.test.ts`) derive `validBlock` from it: every valid block resolves, resolving
   is idempotent, and migrating equals storing the latest version.
   Forgotten: the contract test fails with `Forgotten: step 5 of "Adding a block"`, naming the
   block.
6. Run `npm run verify`. The tool catalog test (`tool-definition.test.ts`) exports every
   registered block as a tool with no edit; it fails if the schema cannot be expressed in JSON
   Schema (for example a `z.date()`): use a string format instead.

## Adding a block version (migration)

1. Keep the published definition and rename its export to `<type>V<n>` (for example
   `testimonialV1`). Never change its schema.
2. Define version `n + 1` with `migrate: { from: <type>V<n>, up }`. `up` receives the validated
   output of version `n` and returns the input of version `n + 1`, which is validated again.
   Forgotten: migrating from another type or skipping a version is a type error on `migrate`
   (and a `BlockDefinitionError` at run time).
3. Register only the latest version in `createRegistry`; older versions are reached through
   `migrate.from`.
   Forgotten: registering two versions of one type throws `DUPLICATE_TYPE`.
4. Add the migration case to `<type>/<type>.test.ts` (it pins the exact output of `up`) and the
   new version to `VALID_PROPS[<type>]` in `packages/registry/src/__testing__/valid-props.ts`
   (resolve is idempotent; migrating equals storing the new version).
   Forgotten: the contract test fails with `Forgotten: step 4 of "Adding a block version"`, naming
   the type and version.

## Core boundaries

`packages/registry/src/*.ts` (outside `blocks/` and tests) may import only relative modules and
`import type` from `@standard-schema/spec`.
Forgotten: `boundaries.contract.test.ts` fails, naming the file and the import.

## Planned

Known gaps, left for later on purpose; do not work around them in a block:

- A redaction hook for `FallbackBlock.raw`: a fallback keeps the raw input, which may carry
  personal data into logs through `onFallback`.
- Dynamic `import()` detection in `boundaries.contract.test.ts`: it checks only static imports.
- Tighter `toolCallToBlock` typing: it returns `{ type: string; version: number }` instead of the
  registered union.

## Skills

- `.claude/skills/add-block/SKILL.md`: the golden path above, as a skill.
- Planned with their chapters: add a plugin (4), add a remote (9), migrate a block version
  (its own skill once migrations carry data from the CMS).

## MCP

No `.mcp.json` yet: there is no dev-time server worth configuring for this slice. Chapter 12 adds
the repository's own MCP server, exposing the registry catalog, and the `.mcp.json` that starts
it.
