# AGENTS.md

Single source of instructions for every coding agent in this repository. `CLAUDE.md`,
`.github/copilot-instructions.md` and `.cursor/rules/agents.mdc` only point here: edit this file,
never the adapters.

This is the companion code of the book *Arquitectura frontend avanzada*. One system grows chapter
by chapter: a typed page builder whose block registry serves a CMS, experiments and an LLM. The
book excerpts this code, so a change here is a change to the book: keep it small, typed and tested.

## Stack

- Node 24 (`.nvmrc`), npm workspaces: `packages/*` and `apps/*`.
- TypeScript 7, strict, with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
  `verbatimModuleSyntax`. Packages export their TypeScript sources; there is no build step yet.
- Vitest 5: behaviour tests (`*.test.ts`) and type tests (`*.test-d.ts`, `expectTypeOf`), run
  together by `npm test`. fast-check for property tests.
- Biome for lint and format.
- `packages/registry` (`@afa/registry`, chapters 2 and 3): `defineBlock`, `createRegistry`,
  `resolveBlock`/`resolvePage`, `toToolDefinitions`, and the block loaders (`load`, `cache`,
  `loadPlanOf`, `blockTag`, `LoadContext`). Its core depends only on the `@standard-schema/spec`
  types; zod (and valibot in one test) appear only in blocks and tests. No React, no Next.js.
- `packages/blocks-react` (`@afa/blocks-react`, chapter 3): one React Server Component per block
  (`exampleViews`), plus the only client island, `add-to-cart.tsx`.
- `apps/web` (`@afa/web`, chapter 3): Next.js 16.4.6 App Router with Cache Components
  (`cacheComponents: true`, `partialPrefetching: true`), React 19.3.1. The composition root of
  the page builder: content source, catalog, renderer, preview.
- `tooling/`: repository checks shared by the tests (`client-boundary.ts`).

## Commands

Run from the repository root:

- `npm ci`: install exactly what the lockfile says.
- `npm run lint`: Biome lint and format check (`npm run lint:fix` writes the fixes).
- `npm run typecheck`: `tsc --noEmit` over the packages, then `next typegen` and `tsc` over
  `apps/web`.
- `npm test`: Vitest, behaviour and type tests (packages, `apps/web` and `tooling`).
- `npm run build`: `next build` of `apps/web`. It fails on a Cache Components error (uncached data
  outside Suspense) and on a type error.
- `npm run verify`: all of the above, cheapest first, ending with `npm run build`. CI runs
  exactly this. Run it before every commit.
- `npm run dev`: the web app on http://localhost:3000. Preview needs a secret:
  `PREVIEW_SECRET=dev npm run dev`, then open `/api/preview?secret=dev` (`/api/preview/exit`
  leaves it). Without `PREVIEW_SECRET`, preview answers 404. Never install browsers here: there
  is no Playwright suite, `next build` is the end-to-end gate.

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
- A loader returns plain, serializable data (it crosses a cache and the RSC boundary): no class
  instances, no functions, no `Date` (use an ISO string), no `Map`.
- Code, identifiers, comments and the demo UI copy in English; the README is in Spanish.
  Conventional commits.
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
6. Write its view, test first in `packages/blocks-react/src/views.test.tsx`: a Server Component
   `packages/blocks-react/src/<type>.tsx` typed `BlockView<typeof <block>>`, added to
   `exampleViews` in `packages/blocks-react/src/index.ts`. Markup only; anything interactive is a
   client island (see "Client islands"). If the block needs data, follow "Adding a loader to a
   block" too.
   Forgotten: `exampleViews` is a `BlockViews<ExampleRegistry>`, so a missing view is a type error
   there, and `views.test.tsx` fails with `Forgotten: step 6 of "Adding a block"`.
7. Run `npm run verify`. The tool catalog test (`tool-definition.test.ts`) exports every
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

## Adding a loader to a block

A block that needs data beyond its props (products, prices, a feed) declares a server loader.
The registry stays framework-free: it carries the loader and its cache strategy, the web app
applies them with `'use cache'`, `cacheTag` and `cacheLife`.

1. Write `<type>/<type>.load.test.ts` first, with a fake of the port (see
   `product-grid.load.test.ts`): what the loader returns for given props, and the tags it
   declares.
   Forgotten: `blocks.contract.test.ts` fails with
   `Forgotten: step 1 of "Adding a loader to a block"`, naming the block.
2. Add `load: async (props, context: { readonly <port>: <Port> }) => data` and
   `cache: { tags: (props) => [...], life }` to the `defineBlock` call. `props` are the schema
   OUTPUT; `data` must be serializable. `life` is a `CacheLifeProfile` (`seconds`, `minutes`,
   `hours`, `days`, `weeks`, `max`: the Next.js presets). Name each tag after the data it covers,
   `<entity>:<id>` (`product:SKU-1`); never `block:`.
   Forgotten: `defineBlock` throws `LOAD_WITHOUT_CACHE` (a cache without a loader throws
   `CACHE_WITHOUT_LOAD`) at module load; a tag that is empty, has spaces or starts with `block:`
   fails `blocks.contract.test.ts` with `Forgotten: step 2 of "Adding a loader to a block"`.
3. If the loader needs a port the app does not supply yet, define its interface beside the block
   (`product-grid/catalog.ts`), write an adapter in `apps/web/src/<port>/`, and add it to
   `loadContext` in `apps/web/src/page-builder/registry.ts`.
   Forgotten: `loadContext` is a `LoadContext<AppRegistry>`, the intersection of every loader's
   context, so `npm run typecheck` names the missing port.
4. The view now receives `{ props, data }` with `data` typed from the loader.
   Forgotten: a type error in the view (`ViewInput` adds `data` only for a block with a loader).
5. Run `npm run verify`. `cache-tags.contract.test.ts` checks the seed content against the
   Next.js limits (128 tags per `cacheTag` call, 256 characters per tag): a tag over them is
   dropped with only a warning, and preview could no longer invalidate that block.

## Cache tags

- `block:<id>`: one block instance on a page. Added by the renderer (`loadPlanOf`, `getPage`),
  reserved: a block never declares it. It is what preview invalidates.
- `page:<slug>`: the stored page (`getPage`), together with `block:<id>` of every block it holds
  (`pageEntryTags` in `apps/web/src/page-builder/page-tags.ts`). Publishing a block the published
  page does not hold yet expires it: that entry is not tagged with the new block.
- `<entity>:<id>`: data a loader read, declared by the block (`product:<id>`). A webhook from the
  catalog would invalidate it with `revalidateTag(tag, 'max')` in a Route Handler.

Block ids are kebab-case, at most 64 characters, unique per page, and a page holds at most 127
blocks (one `cacheTag` call: the page tag plus one per block); the in-memory adapter enforces it.

## Preview

`/api/preview?secret=<PREVIEW_SECRET>` enables Draft Mode (`draftMode().enable()` in a Route
Handler). In Draft Mode every `'use cache'` scope runs on each request and stores nothing, and
`getPage` reads the drafts (it reads `draftMode().isEnabled`, the one request value allowed in a
cache scope). The preview bar lists the blocks whose draft is not published; its form calls the
`publishBlock` Server Action, which publishes that block and calls `updateTag('block:<id>')`.
`updateTag` runs only in a Server Action. The page entry and the data of that block expire. The
other blocks keep their cached data. A block's first publish (it had no published version) also
calls `updateTag('page:<slug>')`: the published page entry holds no `block:<id>` for it yet
(`publishBlockWith` in `apps/web/src/preview/publish.ts` returns the expired tags).

In production a block that cannot render (a resolution fallback, or a loader that threw) renders
nothing, not even its section and tag: `BlockSlot` renders the frame after the data. In
development it shows a `role="note"` that names the block and the reason.

## Client islands

`'use client'` marks a module and everything it imports as client code. Rules:

- Only a block's interactive part is an island, and it receives plain data as props (two strings
  for `AddToCart`), never a server module.
- A server module that must never reach a client bundle starts with `import 'server-only'`
  (`content.ts`, `catalog.ts`, `registry.ts`, `load-block.ts`, `get-page.ts`).
- `apps/web/src/client-boundary.contract.test.ts` follows the value imports, dynamic `import()`
  and `require()` of every `'use client'` module (relative paths and `@afa/*` exports) and fails,
  with the chain, on `server-only`, `next/cache`, `next/headers` or `node:*`. It stops at a
  `'use server'` module: an island may import a Server Action (it gets a reference, not the
  code). A function-level `'use server'` does not count: that module is followed.
  Forgotten: it also pins `CLIENT_ISLANDS`, so a new `'use client'` file fails until it is listed
  there in the same change.

## Core boundaries

`packages/registry/src/*.ts` (outside `blocks/` and tests) may import only relative modules and
`import type` from `@standard-schema/spec`. Dynamic `import()` and `require()` count as imports
(`importsOf` of `tooling/client-boundary.ts`).
Forgotten: `boundaries.contract.test.ts` fails, naming the file and the import.

## Planned

Known gaps, left for later on purpose; do not work around them in a block:

- A redaction hook for `FallbackBlock.raw`: a fallback keeps the stored input (also for a load
  fallback), which may carry personal data. `reportFallback` logs only the reason; a custom
  `onFallback` must do the same until the hook exists.
- Tighter `toolCallToBlock` typing: it returns `{ type: string; version: number }` instead of the
  registered union.
- Next.js 16.4.6 logs `Unexpected cache miss after cache warming phase during prerendering` on
  requests in Draft Mode (the cache keys are deterministic; Draft Mode stores nothing, so the
  final phase misses). The draft renders correctly. Revisit on the next Next.js release.
- The TanStack Start version of the renderer (composite components) that the chapter compares.
- AI blocks that stream through the same Suspense boundaries (chapter 12 thread).

## Skills

- `.claude/skills/add-block/SKILL.md`: "Adding a block" and "Adding a loader to a block", as a
  skill.
- Planned with their chapters: add a plugin (4), add a remote (9), migrate a block version
  (its own skill once migrations carry data from the CMS).

## MCP

No `.mcp.json` yet: there is no dev-time server worth configuring for this slice. Chapter 12 adds
the repository's own MCP server, exposing the registry catalog, and the `.mcp.json` that starts
it.
