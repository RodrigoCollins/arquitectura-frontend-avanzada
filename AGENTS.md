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
- `packages/registry/src/generative.ts` (chapter 12): model output as blocks. `copyModelInput`
  (plain data only, copied once, within `GENERATIVE_LIMITS`), `admitToolCall` (catalog, limits,
  schema), `createDraft` (a page a model fills across turns, with one set of limits),
  `admitToolCalls` (a turn, block by block) and `composePage`.
- `packages/agent` (`@afa/agent`, chapter 12): a model behind a port. `ModelPort`, `runAgent` (the
  loop: only offered tools run, every step is paid, nothing a tool returns reaches `system`),
  `createMeter` (token, cost, step and time budgets), `definePrompt` (versioned, fingerprinted
  prompts), `replayModel`/`recordingModel` and `scoreEval`. No provider SDK, no workspace package,
  no runtime global.
- `packages/blocks-react` (`@afa/blocks-react`, chapter 3): one React Server Component per block
  (`exampleViews`), plus one client island, `add-to-cart.tsx`.
- `packages/plugins` (`@afa/plugins`, chapter 4): `definePlugin`, `createPluginHost` (order,
  duplicate ids, guarded `render`), and the `Slots` and `Register` interfaces the host augments.
  Framework-free: it imports nothing outside itself.
- `packages/tokens` (`@afa/tokens`, chapter 5): the design tokens, DTCG 2025.10 JSON in
  `tokens/` (a resolver document, `tokens.resolver.json`, with a `brand` and a `theme`
  modifier), and a small compiler in `src/` that writes `generated/tokens.css` (custom properties
  per brand and theme) and `generated/tokens.ts` (typed names and values). No Style Dictionary.
- `packages/ui` (`@afa/ui`, chapter 5): headless components on platform primitives. `Popover`
  is the HTML `popover` attribute, anchored in CSS: no JavaScript, no positioning library.
- `packages/server-functions` (`@afa/server-functions`, chapter 6): `defineServerFunction`,
  `definePolicy`, `anyone`, `ok`/`fail`, `isPlainData`, and `redactIncident` with
  `SafeMessageError` for the server log. Server functions as public endpoints
  with a contract. Framework-free: only `import type` from `@standard-schema/spec`.
- `packages/cart` (`@afa/cart`, chapter 7): the cart as a hexagonal core. The domain (`cart.ts`,
  `pricing.ts`: lines, limits, quotes in integer cents), its ports (`ports.ts`: `CartRepository`,
  `PriceList`), the use cases over the ports (`service.ts`: `cartCommands`, `cartPricing`), two
  adapters that run anywhere (`memoryCartRepository`, `staticPriceList`) and, under
  `@afa/cart/testing`, the contract suite of each port (`cartRepositoryContract`,
  `priceListContract`). Framework-free and runtime-free: it imports nothing outside itself.
- `packages/cart-effect` (`@afa/cart-effect`, chapter 7): the add command written with Effect 4
  services and layers, over the same adapters. A comparison: no app imports it.
- `packages/sync` (`@afa/sync`, chapter 11): server state kept in step with a client, generic
  over the state, the mutation and the error. `defineMachine` (a typed state machine as a table,
  with `unreachableStates`), the receiver (`receive`, `createReceiver` over a `DocStore`,
  `memoryDocStore`) and the local-first engine (`createSyncEngine`, `pushMachine`). Under
  `@afa/sync/testing`, `fakeClock` and `simulatedNetwork`. Framework-free and runtime-free.
- `packages/telemetry` (`@afa/telemetry`, chapter 15): one trace per interaction. `createTracer`
  (spans as plain records, bounded queue, events and links, sampling by trace id, `record` for
  errors and fallbacks whatever the sampling), the W3C `traceparent` read as untrusted input
  (`parseTraceparent`, `formatTraceparent`), the attribute allow-list (`ATTRIBUTES`,
  `redactAttributes`), `spansFrom` (a browser's spans, read as untrusted input), `toOtlp` (the
  OpenTelemetry adapter, OTLP/JSON) and `traceModelCall` (a span per model call, with tokens and
  cost). Under `@afa/telemetry/testing`, `memoryExporter`, `manualClock`, `sequentialIds` and
  `silentTracer`. Framework-free and runtime-free.
- `apps/cart-api` (`@afa/cart-api`, chapter 7): the cart as an HTTP API for other clients, a
  web-standard fetch handler (`export default { fetch }`) over a key-value store. Its
  `tsconfig.json` has only the `webworker` and `es2024` libs and no Node types.
- `packages/federation` (`@afa/federation`, chapter 9): the host's side of a Module Federation 2
  remote, as data: `readManifest` (an `mf-manifest.json`, untrusted), `negotiate` (which shared
  modules the remote takes from the host, before any of its code runs), `remoteBytes` and
  `satisfies` (the `^`, `~` and exact ranges). It imports nothing, not even the MF runtime.
- `apps/reviews-remote` (`@afa/reviews-remote`, chapter 9): another team's blocks, deployed on
  their own. A Vite 8 build with `@module-federation/vite` that exposes `./blocks-v1` (block
  definitions in the `reviews-*` namespace and their Server Component views) and shares React
  as a singleton. Nothing imports it; the page builder loads it at run time.
- `apps/registry-mcp` (`@afa/registry-mcp`, chapter 12): the registry as an MCP server (MCP
  TypeScript SDK v2, spec 2026-07-28, stdio). The catalog as a resource (`registry://catalog`),
  each block as a tool with its own schema (`toToolDefinitions`), each call admitted by
  `admitToolCall`, and a preview MCP App (`ui://afa/block-preview.html`, ext-apps 2026-01-26)
  that writes with `textContent` only. `npm start -w @afa/registry-mcp`; `.mcp.json` starts it.
- `apps/web` (`@afa/web`, chapters 3 to 10): Next.js 16.4.6 App Router with Cache Components
  (`cacheComponents: true`, `partialPrefetching: true`), React 19.3.1. The composition root of
  the page builder: content source, catalog, renderer, preview, the slots it declares
  (`src/plugin-host/`), its plugins (`src/plugins/<id>/`) and its remotes (`src/remotes/`). Two
  routes: `/` and `/care`, and the checkout at `/cart` (chapter 11), which is not a page of the
  builder. The workspace view a link opens lives in the query (`src/workspace-view/`, chapter 10).
  Its `src/ai/` (chapter 12) composes the agent with the registry: `provider.ts` (the one module
  that names a provider: model ids, prices, timeouts, budgets, over the AI SDK), `prompts/`
  (released prompt files), `compose-page.ts` and the evals in `src/ai/evals/`.
- `packages/url-state` (`@afa/url-state`, chapter 10): the URL as a public contract. Value kinds
  (`choice`, `token`, `tokenSet`) of unreserved characters only, versions with typed migrations
  (`defineUrlVersion`), and `createUrlCodec`: `decode` reads any query and never throws, `encode`
  writes the one canonical query. Under `@afa/url-state/testing`, `urlContract`: the released
  snapshot, the pinned links and the properties. Framework-free and runtime-free.
- `apps/web/src/cache/` (chapter 14): the cache as an API. `tags.ts` (the tag families, each
  with what it covers and who owns it, and `tags` that spells every tag), `scopes.ts`
  (`CACHE_SCOPES`: every `'use cache'` function with its key and the families it carries),
  `invalidations.ts` (`INVALIDATIONS`: every mutation that expires tags, how and from which
  module; `invalidationGaps`), `next-cache.ts` (`tagScope` and `expire`, the one module that
  calls `cacheTag`, `updateTag` and `revalidateTag`), `life.ts` (the `cacheLife` presets and
  where each lands: App Shell, prerender or dynamic hole) and the catalog webhook.
- `apps/web/src/performance/` (chapter 14): `PERFORMANCE_BUDGETS` per route (`ensureStatic`, and
  the HTML, first-load JavaScript and CSS bytes of the build) and `check-built-shell.ts`, which
  measures them on the output of `next build`.
- `tooling/` (chapter 8 adds the workspace and the budgets): repository checks shared by the
  tests (`client-boundary.ts`, `server-boundary.ts`, `route-graph.ts`), the workspace graph
  (`workspace-graph.ts`, checked against the layers of `architecture.ts` by
  `workspace.contract.test.ts`) and the client bundle of a route (`route-bundle.ts`, Rolldown).
- `docs/security-sources.md`: every security fact of chapter 6 with its primary source.
- `site/`: articles based on the book, published to GitHub Pages with Jekyll by
  `.github/workflows/pages.yml`. Not part of the app, its build or `npm run verify`.

## Commands

Run from the repository root:

- `npm ci`: install exactly what the lockfile says.
- `npm run lint`: Biome lint and format check (`npm run lint:fix` writes the fixes).
- `npm run typecheck`: `tsc --noEmit` over the packages (and the tests of `apps/cart-api`), then
  over `apps/cart-api` with its own `tsconfig.json` (no Node types), then `next typegen` and `tsc`
  over `apps/web`.
- `npm test`: Vitest, behaviour and type tests (packages, `apps/web` and `tooling`).
- `npm run tokens`: compiles the DTCG sources into `packages/tokens/generated/`, then warns
  (`warning DEPRECATED_TOKEN`) about every deprecated token still used under `apps/`.
- `npm run tokens:codemod [-- <paths>]`: rewrites the uses of deprecated tokens to their
  replacements (default `apps/`).
- `npm run measure:cart`: bundles the plain and the Effect composition of the cart with Rolldown
  (minified, for the browser) and prints their bytes, raw and gzipped. Not part of `verify`.
- `npm run measure:routes`: bundles each route's client code as the route budgets do and prints
  its bytes (minified and gzip) and its heaviest modules. Not part of `verify`; the budgets are,
  through `npm test`.
- `npm run measure:remote`: builds the reviews remote into a temporary folder, negotiates with a
  host that shares zod and one that does not, and prints the files and bytes each one loads
  (raw and gzip) and the shared copies left unloaded. Not part of `verify`; the remote's budget
  is, through `npm test`.
- `npm run eval`: the generative UI evals (`apps/web/src/ai/evals`), replayed from their
  recordings, with the report printed. They also run in `npm test`. `npm run eval:live` runs the
  same cases against the live model; it needs `ANTHROPIC_API_KEY` in the environment and costs
  money (about `BUDGETS.composePage` per case). `EVAL_RECORD=1 npm run eval:live` writes each
  live run as `<case>.live.json`, next to its case; run `npm run lint:fix` after it.
- `npm start -w @afa/registry-mcp`: the registry's MCP server on stdio (what `.mcp.json` runs).
- `npm run mutation`: Stryker 10 over the guards' own code (`stryker.config.mjs`: the core
  boundary, the workspace graph, the guard inventory, the budget ratchet, the pact verifier),
  about a minute and a half. Prints each surviving mutant and the score per file, and fails under
  a total score of 80. Not part of `verify`.
- `npm run build`: `vite build` of `apps/reviews-remote` (into its `dist/`), then `next build` of
  `apps/web`, which loads that folder while it prerenders. It fails on a Cache Components error
  (uncached data outside Suspense) and on a type error; a remote that does not load does not fail
  it (the block falls back, see "Remotes").
- `npm run check:shell`: after `npm run build`, measures each route's built HTML, the JavaScript
  and CSS it loads (framework included) and its cache tags against `PERFORMANCE_BUDGETS` (see
  "Performance budgets"). It reads `apps/web/.next`; run the build first.
- `npm run verify`: all of the above, cheapest first, ending with `npm run build` and `npm run
  check:shell`. CI runs exactly this. Run it before every commit.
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
- Code, identifiers, comments and the demo UI copy in English. `README.md` is in English and
  `README.es.md` is its Spanish translation: change both together. Conventional commits.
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
3. Write the schema and `defineBlock({ type, version: 1, schema, description, summary })`. The
   props of `summary` (one line of text: what the MCP preview, a log and a model read) are
   inferred from the schema output; never write a props interface by hand. The view is step 6.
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

## Adding a block version

A migration: a published version never changes.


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

## Design tokens

The app's whole visual identity (the Registry look of the book cover: block outlines, mono block
tags, a selection blue, one orange accent) comes from `packages/tokens`. Three layers:

- `core.tokens.json`: primitives (`palette.*`, `font.*`, `text.*`, `space.*`, `size.*`,
  `leading.*`, `tracking.*`, `duration.*`). Nothing outside the package reads a palette token.
- `brand/<brand>.tokens.json`: what changes per identity (`brand.select.*`, `brand.accent.*`).
  `registry` (default) and `mono`.
- `theme/<theme>.tokens.json`: the semantic colours the app reads (`color.*`), as aliases.
  `light` (default) and `dark`.

The resolver merges core, the brand, the theme and `compat.tokens.json` (deprecated names) in
that order, then resolves the aliases (Resolver module 2025.10, sections 4.1.4 and 6.3). The CSS
keeps an alias as `var(--target)`, so the base rule `:root` sets every token and the other rules
set only what differs: `:root[data-theme="dark"]`, `:root[data-brand="mono"]`, their
combination, and `@media (prefers-color-scheme: dark) { :root:not([data-theme]) }`.
`css.test.ts` checks, with fast-check, that this cascade gives every brand and theme exactly its
own values.

- `generated/` is committed, not built in `verify`: the app, `tsc` and a reader of the
  repository (and the book) need it without a step, and `tokens.contract.test.ts` regenerates it
  in memory and fails if the committed files differ.
- The compiler never throws on a bad source: it returns every issue with a code (`INVALID_NAME`,
  `INVALID_GROUP`, `MISSING_TYPE`, `INVALID_TYPE`, `UNSUPPORTED_TYPE`, `UNSUPPORTED_FEATURE`,
  `INVALID_VALUE`, `UNKNOWN_REFERENCE`, `CIRCULAR_REFERENCE`, `TYPE_MISMATCH`, `NAME_COLLISION`,
  `INVALID_RESOLVER`, `MISSING_IN_CONTEXT`), and `npm run tokens` writes nothing.
- Stricter than DTCG on purpose: names are lowercase kebab-case (they become custom properties
  and TypeScript keys), colours are `srgb` (the contrast check needs sRGB), and composite types
  are not compiled yet (`UNSUPPORTED_TYPE`). A `$` property it does not read (`$extends`,
  `$root`, `$ref` on a group or token, a group's `$deprecated`) is `UNSUPPORTED_FEATURE`, never
  ignored (`flatten.ts`). DTCG dimensions are `px` or `rem` only, so a value in `em` is a
  `number` token multiplied in CSS (`calc(var(--tracking-tight) * 1em)`).
- `globals.css` only composes tokens. `apps/web/src/styles/tokens.contract.test.ts` fails on a
  colour the app chooses itself (a hex colour, a colour function, or any named or system colour
  of CSS Color 4; `transparent`, `currentColor` and `inherit` choose none), there or in an
  inline `style={{ … }}` of a TSX module under `apps/web/src`; on a `var()` that names no
  token, on a token set in the app, on a deprecated token used anywhere under `apps/`, and on a
  custom property that reads itself, directly or through others, in `globals.css` and
  `tokens.css` together (`customPropertyCycles` of `tooling/css.ts`, which prints the cycle:
  `--face-display -> --face-display`). Such a property computes to the guaranteed-invalid value,
  so the body text would fall back to the browser's serif. A web face from `next/font` comes
  first and the token stack after it: `--face-display: var(--font-schibsted), var(--font-display)`.
- `src/` is pure (`boundaries.contract.test.ts`): only `build.ts` and `cli.ts` touch the disk.
  `cli.ts` runs on Node 24 as TypeScript (type stripping), which is why this package imports
  with `.ts` extensions (`allowImportingTsExtensions` in the root `tsconfig.json`) and uses no
  enum or parameter property.

## Adding a token

1. Add it to the DTCG source. A raw value is a primitive in `core.tokens.json`; what the app
   reads is a semantic alias to it in every theme file (and every brand file, if it changes per
   brand). Give it a `$description` in `theme/light.tokens.json` (the default theme documents the
   generated outputs).
   Forgotten: `tokens.contract.test.ts` fails on `compiles without issues` with
   `MISSING_IN_CONTEXT <path>`, naming the brand and theme without it.
2. Run `npm run tokens` and commit `packages/tokens/generated/` with the source.
   Forgotten: `tokens.contract.test.ts` fails with `Forgotten: run npm run tokens`.
3. If it is a text or mark colour, add its pairs to `CONTRAST_PAIRS` in
   `packages/tokens/src/contrast-pairs.ts` (4.5 for text, 3 for a mark that is not text). They
   are checked in every brand and theme.
   Forgotten: nothing fails; a pair is a design decision. Review the pairs in the change.
4. Read it with `var(--<group>-<name>)` in `apps/web/src/styles/globals.css`, or as
   `cssVars.<key>` or `values.<brand>.<theme>.<key>` from `@afa/tokens` in TypeScript.
   Forgotten (a typo): `tokens.contract.test.ts` of the app fails on the unknown `var()`; in
   TypeScript, a type error.

## Adding a theme or a brand

1. Add the context to the `theme` or `brand` modifier of `tokens.resolver.json` and its file
   under `theme/` or `brand/`, defining every token the other contexts of that modifier define.
   Forgotten: `MISSING_IN_CONTEXT`.
2. Run `npm run tokens`. The CSS gains its `[data-theme]` or `[data-brand]` rules (a `light` or
   `dark` theme also follows `prefers-color-scheme`), the TypeScript gains the literal in `Theme`
   or `Brand`, and the contrast tests run on the new context with no edit.
3. Set `data-theme` or `data-brand` on `<html>` where the app should use it.

## Deprecating a token

A token is renamed, never just removed: consumers get one deprecation period.

1. Add the new token (see "Adding a token"). Keep the old name in `compat.tokens.json` as an
   alias of the new one with `"$deprecated": "Use {<new.path>}: <why>."`; the first reference in
   that explanation is the replacement.
   Forgotten (no reference): `tokens.contract.test.ts` fails with
   `Forgotten: a $deprecated explanation names its replacement first`.
2. Run `npm run tokens`. The TypeScript key is marked `@deprecated` (the editor strikes it
   through), the CSS comment says so, and the command warns about every use under `apps/`.
3. Run `npm run tokens:codemod`: it rewrites `--old-name`, `.oldKey`, `['oldKey']` (any quote),
   `{ oldKey: x }`, `{ oldKey }` (to `{ newKey: oldKey }`, keeping the local name) and
   `{old.path}` to the replacement, whole names only (`deprecation.ts`; a string transform,
   because the spellings live in CSS, TypeScript and JSON, and TypeScript 7 ships no stable
   JavaScript compiler API: TS 7.0.2 ships only `typescript/unstable/*`).
   Forgotten: the app's `tokens.contract.test.ts` fails with
   `Forgotten: run npm run tokens:codemod`, naming file and line.
4. After the period, delete the alias from `compat.tokens.json`.

`color.select-ink` became `color.on-select` this way (`25a6d45`), and its alias left in chapter 16,
when its metric in `tooling/fitness.ts` counted no use ("Evolving an API").

## Components (`@afa/ui`)

- Headless: no style of its own, only the class names the app passes for each part
  (`classNames`), styled in `globals.css` with the tokens. They import only `react`
  (`packages/ui/src/boundaries.contract.test.ts`) and are Server Components: no `'use client'`.
- `Popover` renders a `<button popovertarget>` and a `<div popover="auto" role="dialog">` named by
  its heading (`h2`, or the `headingLevel` its place in the outline needs, 2 to 6), with a close
  button (`popovertargetaction="hide"`). The browser opens and closes
  it (Escape and a click outside included), puts it in the top layer, moves the focus order into
  it and back to the trigger, and exposes the trigger-popover relation (MDN, "Using the Popover
  API"). The trigger is the popover's implicit anchor, so `position-area` places it with no
  `anchor-name` and no script; `@supports (position-area: block-end)` keeps the centred popover
  of the browser where anchor positioning is missing. Where the Popover API itself is missing,
  no user-agent rule hides a closed popover: `.popover` is `display: none` and only
  `.popover:popover-open` shows it (a browser that does not know the selector drops the rule),
  so the panel takes no room and no tab stop, and `@supports not selector(:popover-open)` hides
  each `[popovertarget]` trigger that could open nothing (`popover.contract.test.ts` in
  `apps/web/src/styles`). React 19.3 writes `popoverTarget` with
  its capitals; HTML attribute names are case-insensitive, so the browser reads it as
  `popovertarget`.
- Why not Base UI: its `Popover.Positioner` positions with Floating UI in JavaScript
  (`@base-ui/react` 1.9.0 depends on `@floating-ui/react-dom`), and the browser already does it.
  Base UI is the comparison in the chapter, not a dependency.
- Motion: the open and close are CSS (`@starting-style`, `transition-behavior: allow-discrete`),
  because the browser owns the open state: React's `<ViewTransition>` animates only an update
  React commits inside a Transition, never a light dismiss. `<ViewTransition>` with
  `addTransitionType` animates what React owns: the share result (`share-actions.tsx`), whose
  class follows its type (`share-done`, `share-failed`). Both respect
  `prefers-reduced-motion`.

## Cache tags

A cache tag is an API between the data and every cache entry that holds it, so the tags, the
scopes that carry them and the mutations that expire them are declared tables in
`apps/web/src/cache/` (strict TDD; `cache.contract.test.ts` and `invalidations.test.ts` name what
you forgot):

- `TAG_FAMILIES` (`tags.ts`): `block:<id>` (one block instance: its stored props and its loaded
  data; added by the renderer, a block never declares it), `page:<slug>` (the stored page: its
  title and its list of blocks), `product:<sku>` (data a loader read from the catalog) and
  `remote:<name>` (what a remote resolved or rendered). Each names its owner, whose change must
  expire it. `tags.<family>(id)` is the one place a tag is spelled; `familyOf` refuses an
  undeclared family, an empty id, a space and a tag over 256 characters (Next.js skips those
  with only a warning).
- `CACHE_SCOPES` (`scopes.ts`): every `'use cache'` function, with its directive, its parameters
  (the cache key Next.js serializes, together with the build and the function) and the families
  its entries carry.
- `INVALIDATIONS` (`invalidations.ts`): `publishBlock` expires `block` and `page` now
  (`updateTag`, read-your-own-writes, Server Actions only); `catalogChanged` expires `product` in
  the background (`revalidateTag(tag, 'max')`: the next visitor gets the stale entry while a
  fresh one is made), from `POST /api/catalog-changed`. `remote` is expired by nothing, and
  says why in `unexpiredBecause` (see "Planned", Remotes).
- Only `apps/web/src/cache/next-cache.ts` imports `cacheTag`, `updateTag`, `revalidateTag`,
  `revalidatePath` or `refresh`. A scope calls `tagScope('<its name>', ...tags)`, typed to its
  families; a mutation calls `expire('<its name>', tag)`, typed to its families, and `expire`
  picks `updateTag` or `revalidateTag` from its row. `cacheLife` stays in each scope, where
  Next.js asks for it. A block's own tags come from its code: `loadBlockData` checks each with
  `cacheTagOf`, and one of an undeclared family throws (the block falls back; nothing is cached).
- Every scope is a function at the top level of its module: a scope nested in another function
  keys on the variables it captures, and a module-level directive on every export, and neither
  shows in a parameter list. No package and no other app has a cache scope or imports
  `next/cache`. Import `tagScope` and `expire` by their names (no alias, no namespace); a dynamic
  `import('next/cache')` or a deep `next/dist/` import is a finding.
- A shared scope (`'use cache'`, or `'use cache: remote'`) keys on nothing that names a visitor
  (`cart`, `client`, `session`, `user`... in a parameter name: a heuristic for review, not a
  proof) and reaches no visitor state: no
  `cookies()` or `headers()` (only `draftMode`, the one request value Next.js allows in a cache
  scope) and no module of `VISITOR_STATE.modules` (the server copy of each cart). Read those
  outside the scope; data that belongs to one visitor is not cached in a shared entry.

Block ids are kebab-case, at most 64 characters, unique per page, and a page holds at most 127
blocks (one `cacheTag` call: the page tag plus one per block); the in-memory adapter enforces it.

## Adding a cache scope

1. Declare it in `CACHE_SCOPES`: file, directive, key (its parameter names, in order) and
   families, and tag it with `tagScope('<name>', ...)` from its own module, after one `cacheLife`.
   At most 128 tags: `tagScope` throws past that (Next.js would drop the rest).
   Forgotten: `Forgotten: step 1 of "Adding a cache scope"`.
2. Keep the key to what the entry depends on: every argument, and every variable the function
   captures, is serialized into it. Nothing that names a visitor.
   Forgotten: `Forgotten: step 2 of "Adding a cache scope"`, or the hygiene tests of the contract.
3. Each family it carries is expired by a mutation of `INVALIDATIONS`, or its row in
   `TAG_FAMILIES` says why not (`unexpiredBecause`). A new family is a new row there, with its
   owner.
   Forgotten: `Forgotten: step 3 of "Adding a cache scope"`, naming the family.
4. A new mutation is a row of `INVALIDATIONS` (the families, `now` or `in-background`, its
   module) and an `expire('<name>', tag)` in that module. A Route Handler cannot use `now`.
   Forgotten: `Forgotten: step 4 of "Adding a cache scope"`.
5. Give it a life that keeps it in the App Shell (`placementOf` in `life.ts`; every preset but
   `seconds`): every route is static (see "Performance budgets").
6. Run `npm run verify`.

## Preview

`/api/preview?secret=<PREVIEW_SECRET>` enables Draft Mode (`draftMode().enable()` in a Route
Handler). In Draft Mode every `'use cache'` scope runs on each request and stores nothing, and
`getPage` reads the drafts (it reads `draftMode().isEnabled`, the one request value allowed in a
cache scope). The preview bar lists the blocks whose draft is not published; each has a
`PublishButton` island whose form calls the `publishBlock` Server Action through
`useActionState`. The action runs the `publishBlock` server function (see "Server functions"):
only the draft-mode editor may call it, and it publishes that block and calls
`updateTag('block:<id>')`. `updateTag` runs only in a Server Action. The page entry and the data of that block expire. The
other blocks keep their cached data. A block's first publish (it had no published version) also
calls `updateTag('page:<slug>')`: the published page entry holds no `block:<id>` for it yet
(`publishBlockFunction` in `apps/web/src/preview/publish.ts` returns the expired tags).

In production a block that cannot render (a resolution fallback, or a loader that threw) renders
nothing, not even its section and tag: `BlockSlot` renders the frame after the data. In
development it shows a `role="note"` that names the block and the reason.

## Server functions

Every Server Action is a public endpoint: the client holds only its action ID, and anyone who can
send the same POST can call it, whatever the UI renders (`docs/security-sources.md`). So the app
never writes logic in a `'use server'` module. It defines a server function and exposes it:

- `defineServerFunction({ name, input, policy, handler })` (`packages/server-functions`). On every
  call: read the principal through the `Session` port (a session that resolves with `undefined`
  is `null`, nobody, for the policy and the handler); if the policy `requiresPrincipal` and there
  is none, answer `UNAUTHENTICATED` before reading the input; validate the input with its Standard
  Schema (`INVALID_INPUT` with at most `MAX_ISSUES` issues, each a message and a path); ask the
  policy with the validated input (`FORBIDDEN`, `RATE_LIMITED`); run the handler; check that the
  answer is a `Result` of plain data. `call` never throws or rejects.
- The handler receives the schema OUTPUT (typed from the schema) and `{ principal }` (`P` for a
  policy that requires one, `P | null` for `anyone()`). It returns `ok(value)` or
  `fail({ code: 'CONSTANT_CASE', ...plain })`. The value and the error are typed through to the
  caller (`ResultOf<typeof fn>`); a value that is not plain data (a function, a `Date`, a class
  instance) and a domain error that takes a contract code are type errors, and are `INTERNAL` at
  run time too.
- Anything unexpected (the session, the schema, the policy or the handler throws; the policy
  answers something that is not a decision; the output is not plain data) is
  `{ code: 'INTERNAL', errorId }`. The error itself goes to `runtime.report` with that id;
  `reportIncident` logs what `redactIncident` keeps of it (see "Security rules"). The client
  never sees a message or a stack.
- Policies come from `definePolicy({ name, requiresPrincipal, decide })` only, kebab-case names.
  There is no implicit public function: `anyone()` is the explicit one, named `public`. The app's
  principal is the draft-mode editor (`apps/web/src/server-functions/policies.ts`,
  `session.ts`): Draft Mode is on only after `/api/preview` checked the secret.
- `apps/web/src/server-functions/index.ts` builds every server function with its ports
  (`serverFunctions`). `apps/web/src/app/actions.ts` is the one `'use server'` module, and each
  export only delegates: `return serve(serverFunctions.<name>, <param>);` or
  `return serve(serverFunctions.<name>, fieldsOf(<param>));`, where `<param>` is a parameter of
  the export, so nothing runs before the server function's checks. `serve` (`serve.ts`) supplies
  the session and the reporter; `fieldsOf` turns a form into a plain object for the schema.
- `proposeBlock` is server-only (no action exports it): it takes an LLM tool call
  `{ name, input }` and admits it with `admitToolCall` (the catalog, `GENERATIVE_LIMITS`, then
  `resolveBlock`). Model output meets the same contract as a form post (see "Security rules").
- `server-functions.contract.test.ts` pins the `'use server'` modules (`SERVER_ACTION_MODULES`)
  and every server function with its policy name (`SERVER_FUNCTIONS`), fails on any
  function-level `'use server'`, and checks that each export delegates to the server function of
  its own name.

## Adding a server function

Strict TDD: write each test first and watch it fail. `server-functions.contract.test.ts` names
the step you forgot.

1. Write `<feature>/<name>.test.ts` first, calling `fn.call(raw, runtime)` with a fake session
   (see `preview/publish.test.ts`): the success, each domain error, `UNAUTHENTICATED` (and
   `FORBIDDEN`) with the ports untouched, `INVALID_INPUT` for hostile input, and `INTERNAL` with
   no internal message when a port throws.
2. Write `<name>Function(ports)` returning `defineServerFunction({ name, input, policy, handler })`
   beside its feature (`preview/publish.ts`, `ai/propose-block.ts`). The input is a zod schema
   that bounds every string and array (lengths, patterns); identity never comes from the input,
   only from `principal`.
   Forgotten: a missing policy is a type error, and `MISSING_POLICY` at module load; a value that
   is not plain data is a type error; an entry of `serverFunctions` that `defineServerFunction`
   did not make fails the contract with `Forgotten: step 2 of "Adding a server function"`.
3. Pick or write the policy in `apps/web/src/server-functions/policies.ts`. A check that needs
   the input (ownership) goes in `decide`, never in the handler.
4. Add it to `serverFunctions` in `apps/web/src/server-functions/index.ts`. Only if the browser
   calls it, export it from `apps/web/src/app/actions.ts` as
   `export async function <name>(…) { return serve(serverFunctions.<name>, fieldsOf(formData)); }`
   (or the parameter itself in place of `fieldsOf(formData)`) and nothing else: an argument that
   computes anything (`await db.delete(id)`) runs before the checks and fails the contract. Never a new `'use server'` module, never a function-level `'use server'`.
   Forgotten: the contract fails with `Forgotten: step 4 of "Adding a server function"`.
5. Add `<name>: '<policy name>'` to `SERVER_FUNCTIONS` in
   `apps/web/src/server-functions/server-functions.contract.test.ts`.
   Forgotten: `Forgotten: step 5 of "Adding a server function"`.
6. In the island that calls it, give every code of `ResultOf` a message (a `switch` on
   `error.code`, see `preview/publish-message.ts`: a missing case is a type error) and show
   `errorId` for `INTERNAL`. Run `npm run verify`.

## Security rules

- A Server Function's arguments are client-controlled (react.dev, `'use server'`). Validate them
  with the function's schema; render-time gating is not authorization.
- Authorize on every call through the policy. Identity comes from the session port, never from
  the input (a well-formed id can still name a row the caller does not own).
- Answer plain data only, shaped to what the UI shows. Never a record as stored, never a thrown
  message: `INTERNAL` carries an id.
- Log an incident through `redactIncident` (`packages/server-functions/src/redact.ts`): the
  error id, the function, the stage, the error's class and at most `MAX_FRAMES` stack frames.
  Never the message of a thrown error (a driver error may quote a connection string, a library
  the input), never a thrown value that is not an Error, never its `cause`. The one exception is
  a `SafeMessageError`, whose author writes its message from constants; the core uses it for its
  own checks. Support finds the rest by the error id and the frames, not by the message.
- No module a client island reaches reads `process.env`, except `NEXT_PUBLIC_*`
  (`clientEnvReads` in `tooling/client-boundary.ts`, checked by
  `client-boundary.contract.test.ts`). A secret is read on the server and the island receives the
  plain value it needs.
- Model output is untrusted input. A tool call becomes a block only through the registry
  (`admitToolCall`): an unknown tool is refused, the input is copied once as plain data within
  `GENERATIVE_LIMITS` (characters, depth, values) before any schema reads it, invalid props are
  rejected with issue paths (never the input), props the schema does not declare are dropped, and
  text that carries instructions is a string, rendered escaped. One call is at most one block, a
  draft holds at most `maxBlocks`, and nothing publishes without the editor
  (`ai/propose-block.test.tsx`, `ai/compose-page.test.ts`).
- Tool results are untrusted input too (a product name, a review). The agent loop never puts
  them in `system`, runs only the tools it offered, cuts each output at
  `MAX_TOOL_OUTPUT_CHARS` and runs no tool of a turn cut at its output cap. The guarantees are
  in the code around the model, never in the prompt.
- The framework's protections are a second layer, not the first (`docs/security-sources.md`):
  encrypted action IDs and closures, the Origin check, the 1 MB body limit. The React taint APIs
  are experimental (not in stable React 19.3.1); the repository does not use them.
- Keep `next` patched. The RSC protocol is attack surface (React2Shell, CVE-2025-55182): Next.js
  bundles its own React server build, so the fix comes with the `next` version its advisory
  names, not with the app's `react` version.

## The cart (hexagonal core)

One domain, three runtimes. The domain and its ports live in `packages/cart`; each runtime has
one composition root that picks its adapters, and nothing else in that runtime builds the cart:

- Next.js server: `apps/web/src/cart/server-cart.ts` (`cartPricing` over `catalogPriceList`, the
  product grid's catalog port, and `serverCartSync`, the sync receiver over a memory store). The
  `quoteCart` server function (`quote-cart.ts`, `anyone()`) prices a browser's lines with the
  server's prices; `syncCart` (`sync-cart.ts`, `anyone()`) receives the browser's outbox. Both are
  exported Server Actions.
- Browser: `apps/web/src/cart/browser-cart.tsx` builds the sync engine after hydration
  (`browserCartSync` of `browser-sync.ts`: the outbox in `localStorage`, `syncCart` as transport),
  mounted once in the root layout. The island reaches it through `CartContext` and `CartPort` of
  `@afa/blocks-react/cart`, a port the island declares; `cartPortOf` (`cart-port.ts`) adapts the
  engine to it. The checkout (`checkout.tsx`) reads the engine through `CartSyncContext`. The
  pages stay static.
- Edge: `apps/cart-api/src/worker.ts` (`cartCommands` and `cartPricing` over
  `kvCartRepository` and `kvPriceList`), behind `handleCartRequest` (`http.ts`).
- Tests: the in-memory adapters of `@afa/cart`.

Rules:

- The core (`packages/cart/src/*.ts`) imports only relative modules and names no global of one
  runtime (`process`, `window`, `localStorage`, `fetch`, `crypto`, `Date.now`, `Math.random`...).
  Time, randomness and I/O are ports (`boundaries.contract.test.ts`).
- Domain errors are values (`Result`, CONSTANT_CASE codes). A port that fails rejects, and the
  runtime that called owns the report: `INTERNAL` with an id in a server function, a 500 with an
  id at the edge, `unavailable` in the island (an event handler has no error boundary).
- The domain's data are type aliases, not interfaces: an alias has an implicit index signature,
  so a `Quote` fits the `PlainData` of a server function.
- Stored data is untrusted: an adapter reads its records through `linesFrom` (and its own record
  checks), and a record it cannot read is no cart (`null`), never a throw.
- `save` is optimistic: it stores only over the version it loaded, and `cartCommands` applies the
  change again on a conflict, at most `MAX_ATTEMPTS` times. The contract checks one caller in
  sequence; atomicity against concurrent writers is the store's (see "Planned").
- An adapter translates between models: the cart never imports the grid's `Product`, the island
  never imports `@afa/cart`.

## Sync and optimistic UI (chapter 11)

Three kinds of state, each with one owner:

- Server state: what the server answered last, at its version (`SyncView.confirmed`, the quote of
  the checkout). The browser may estimate it, never decide it.
- Client state: what only the browser has. The outbox (`SyncView.pending`: intents the server has
  not answered) and the UI's own state (`useState`).
- Derived state is computed, never stored: `SyncView.state` is the outbox applied over the
  confirmed state; a rejected mutation leaves the outbox, so the view rolls back by itself.

Rules:

- A mutation is an intent (`add one`), not a state, keyed by `clientId` (one per engine, one per
  tab, never reused) and `seq` (growing). The receiver applies a key once: a replay is
  `duplicate`, also after a rejection. Numbers may skip, never go back.
- The client and the server apply the same function (`applyMutation` of `@afa/cart`); the server
  reads the payload as untrusted (`mutationFrom`) and rejects an unknown one alone, so one bad
  mutation never poisons a batch.
- One push in flight (`pushMachine`): answers cannot overtake each other, and each one replaces
  the confirmed state. A failed push is retried with backoff and jitter, and the timeout doubles
  per failure; a batch the server refuses outright (`INVALID_INPUT`, `UNAUTHENTICATED`,
  `FORBIDDEN`) is dropped as `REFUSED`, never retried forever.
- Each tab writes its own outbox record and adopts the ones of the tabs before it; what it reads
  back is untrusted, and an entry it cannot read is dropped alone (`SAVED_SCHEMA` versions the
  record). An answer older than the confirmed state is a reset the UI shows (`SyncView.resets`).
- Everything is bounded: the outbox (`maxPending`), a push (`batchSize`, which is also the
  `syncCart` schema's limit), the rejections kept, the client marks per doc (`MAX_CLIENTS`) and the
  docs of `memoryDocStore`. Storage is read back as untrusted data.
- `useOptimistic` is for server state the browser can only estimate (the quote); local-first
  data goes through the engine, whose view is already optimistic. A request whose answer may
  arrive after a newer one's goes through `latestOnly`.
- Time is a port (`Clock`): tests drive `fakeClock` and `simulatedNetwork`, never real timers.

## Adding a cart mutation kind

Strict TDD: write each test first and watch it fail.

1. Add the kind to `CartMutation` in `packages/cart/src/mutation.ts`, its case to
   `applyMutation` and its reading to `mutationFrom`, with tests in `mutation.test.ts`.
   Forgotten: the `never` in `applyMutation`'s `default` is a type error naming the kind.
2. Bound its fields in `syncCartInput` (`apps/web/src/cart/sync-cart.ts`) if it adds any.
   Forgotten: `sync-cart.test.ts` rejects the new payload as `INVALID_INPUT`.
3. Give it a tool in `TOOL_OF` and `CART_TOOLS` (`apps/web/src/cart/cart-tools.ts`).
   Forgotten: `TOOL_OF` is a `Record` keyed by kind, so a missing tool is a type error.
4. Run `npm run verify`.

## Generative UI (chapter 12)

A model proposes; the registry decides. The pieces, from the inside out:

- The catalog a model is offered is `toToolDefinitions` of the registry (one `block_<type>` tool
  per block, its schema the block's own) plus read-only tools that change nothing
  (`catalog_search`). The same export feeds the AI SDK, the evals and the MCP server, so no
  consumer can drift from what the renderer accepts.
- A block call becomes a block only through `createDraft(...).admit` (or `admitToolCall` for one
  call): catalog, `GENERATIVE_LIMITS`, schema. The model reads back what was admitted, or the
  reason and the field paths of a rejection, so it can repair once; never its own input.
- `runAgent` (`@afa/agent`) owns the loop and its guarantees: offered tools only, a budget per
  run (`createMeter`: steps, input and output tokens, micro-dollars, wall time by an injected
  clock), each step's output capped by what is left, a truncated turn runs no tool, a failing
  model or tool is a status or an error result, never a throw, and its class, never its message.
- The provider is one module, `apps/web/src/ai/provider.ts`: `MODELS` (ids, list prices,
  timeouts) and `BUDGETS`. The AI SDK sits behind `ModelPort` (`ai-sdk-model.ts`); its tools have
  no `execute` and `maxRetries` is 0, so the SDK runs nothing and every paid call is metered.
- Prompts are released files, `apps/web/src/ai/prompts/<id>/v<n>.md`, pinned by fingerprint in
  `prompts.contract.test.ts`. Every run records the prompt key and the model id.
- The output is a draft for the editor (`DraftPage`: blocks and rejections). Nothing an agent
  writes is published without `publishBlock`.

## Changing a prompt

1. Add `prompts/<id>/v<n+1>.md`; never edit a released file.
   Forgotten: `prompts.contract.test.ts` names the edited key and its new fingerprint.
2. Pin it in `RELEASED` of `prompts.contract.test.ts` and point `PROMPTS` at it.
   Forgotten: "runs the latest version of each prompt" fails.
3. Every eval case names the prompt it was recorded with, so the replayed evals fail until each
   case is recorded again (`EVAL_RECORD=1 npm run eval:live`) or, for a hand-written case, its
   turns are checked and its fingerprints updated.
4. Compare `npm run eval:live` before and after: a prompt change is a model change.

## Adding an eval case

1. Add `apps/web/src/ai/evals/cases/<case>.json`: the request, the model, the prompt and catalog
   fingerprints, and the turns. A hand-written case says `"source": "hand-written"` and lists the
   blocks and rejections the draft must end with in `expected`. `EVAL_RECORD=1 npm run eval:live`
   writes each live run of a hand-written case next to it, as `<case>.live.json` (`"source":
   "recorded"`, no `expected`); a recording never replaces a hand-written case, whose adversarial
   turns a well-behaved model would never write.
2. Run `npm run eval`. A case whose fingerprints are not the current ones fails, naming them.
3. Change `EVAL_THRESHOLDS` (`eval-case.ts`) only on purpose, in its own commit, with the
   report before and after.

## Adding a cart adapter

Strict TDD: write each test first and watch it fail. `packages/cart/src/adapters.contract.test.ts`
names the step you forgot.

1. Write `<adapter>.test.ts` beside the adapter's future file, in its runtime's folder, calling
   `cartRepositoryContract('<name>', () => <make an empty one>)` (or `priceListContract('<name>',
   (prices) => <seeded with prices>)`) from `@afa/cart/testing`, plus the cases only that store
   has: records it cannot read, a refused write.
   Forgotten: `Forgotten: step 1 of "Adding a cart adapter"`, naming the adapter whose test file
   does not run its port's suite. The adapters are found by their return type
   (`): CartRepository {`, `: PriceList =`...), not by a list.
2. Write the adapter as a function that returns the port. It imports `@afa/cart` and its store's
   interface only; the store comes in as a parameter (`storage: () => StorageLike`,
   `kv: KeyValueStore`), so the test passes a fake.
3. Wire it in its runtime's composition root only (`server-cart.ts`, `browser-cart.tsx`,
   `worker.ts`). A new runtime gets its own root.
4. Run `npm run verify`.

## Plugins

The page builder has three extension points, declared in `apps/web/src/plugin-host/slots.ts` by
augmenting `Slots` of `@afa/plugins` (declaration merging): `page.actions` (the page header),
`block.toolbar` (each block's frame, also on a fallback in development) and `sidebar.panels`
(the sidebar's tabs; each contribution declares its tab `label`). A slot is `{ props, ...fields }`:
`props` is what the host passes, any other field is required of every contribution. A
contribution to an undeclared slot, one that reads props its slot does not pass, or one without
the slot's fields does not compile (`slots.test-d.ts`, checked by `npm run typecheck`).

- A plugin contributes at most one entry per slot. Order: `order` (default 0), then plugin id in
  UTF-16 code unit order (the same as code-point order for the ASCII ids allowed), whatever order
  the route lists its plugins in.
- `render` runs on the server (it is a Server Component body) and may be async: it does its async
  work and returns markup. Interactive parts are `'use client'` modules in the plugin's directory,
  given plain props. Never return an async component from `render`: React renders a returned
  component after `host.render` has settled, outside its guard. In development and test,
  `slotItems` (`plugin-host/slot-items.tsx`) turns a render whose result is a React element of an
  async function into a `render` fallback naming the component (`render returned the async
  component <Name>; ...`), reported through `reportPluginFallback`. It checks the returned element
  only, not its children; production skips the check.
- A synchronous component that `render` returns also renders outside the guard, and the host does
  not wrap it: catching its error on the server would mean calling the component inside a guard
  component, which also catches the exception React throws to suspend `use()`, and an error
  boundary does not run on the server. Its error is not silent: during prerender it fails
  `next build` (`Error occurred prerendering page "/care"`, checked with a component that throws
  in `page.actions` and, inside a block's Suspense boundary, in `block.toolbar`). At request time
  (a contribution that renders only in Draft Mode) it goes to Next.js's error handling, not to a
  `PluginFallback`; no test exercises that path. `PluginBoundary` covers the browser only: an error
  thrown while its children render on the client.
- `host.render` never rejects: a `when` or `render` that throws is a `PluginFallback` (`stage`
  `when` or `render`), reported through `onFallback` (`reportPluginFallback`, one line, the reason
  only). In development it shows as a `role="note"`; in production it renders nothing. In the
  browser each contribution sits in `PluginBoundary`, which reports `stage: 'client'`. An error
  boundary catches nothing in event handlers or on the server: an island catches its own handler
  errors (see `share-button.tsx`).
- The sidebar keeps each panel in React's `<Activity>`. In react.dev's words (`<Activity>`): "When
  an `<Activity>` is "hidden", all its children's Effects are cleaned up. Conceptually, the
  children are unmounted, but React saves their state for later." The server HTML holds the
  visible panel only, and an empty `hidden` tab panel for each other one (`panel-tabs.test.tsx`,
  through `renderToStaticMarkup`). The hidden panels mount in the browser; react.dev: "React can
  hydrate the tab buttons first, before it even mounts `Home` or `Video`."
- A fallback hit while a route is prerendered is part of its static shell: the shell keeps the
  note (or nothing, in production) and the fallback is reported once, at build, not on each
  request. A plugin that recovers shows again only when the route renders again: the next build,
  or a revalidation of a cache tag the shell depends on.
- A route enables plugins by importing them in its own `plugins.ts` (`createPluginHost([...],
  { onFallback: reportPluginFallback })`) and passing the host to `PageRenderer`. Nothing else
  imports a plugin: `plugins/catalog.ts` lists them all and only tests import it.
  `plugins/bundle.contract.test.ts` walks each route's layouts and page (`routeGraph` of
  `tooling/route-graph.ts`) and fails if the plugins it reaches, on the server or in its client
  bundle, are not exactly the ones its host enables.

Module augmentation is global to a TypeScript program: every file a `tsconfig` compiles sees the
same `Slots` and `Register`. Two hosts in one program merge their slots (and two declarations of
one slot with different props are an error). A second host needs its own `tsconfig.json`, one
that neither includes nor imports the first host's `slots.ts`, checked by its own `tsc -p` run (as
`npm run typecheck` checks the packages and `apps/web` apart) or joined by project references
(`references` and `composite`). The plugin core keeps its test slots apart the same way:
`packages/plugins/src/__testing__/slots.ts` is in the root `tsconfig`'s program, never in
`apps/web`'s.

## Adding a plugin

Strict TDD: write each test first and watch it fail. The contract tests in
`apps/web/src/plugins/plugins.contract.test.ts` and `bundle.contract.test.ts` name the step you
forgot.

1. Create `apps/web/src/plugins/<id>/`, named exactly as the plugin id (kebab-case, at most 64
   characters), with an `index.tsx` that exports the `definePlugin` result.
   Forgotten: `Forgotten: step 1 of "Adding a plugin"`, naming the directory without `index.tsx`
   or the catalog plugin without a directory. A bad id throws `INVALID_ID` at module load.
2. Write `<id>/<id>.test.tsx` first: render the plugin through `createPluginHost([plugin])` and
   `host.render(slot, props)`, then `renderToStaticMarkup` of the node (see `outline.test.tsx`).
   Forgotten: `Forgotten: step 2 of "Adding a plugin"`.
3. Write `definePlugin({ id, description, slots: { '<slot>': { render, order?, when? } } })`
   against the slots of `plugin-host/slots.ts`. A slot the page builder lacks is a new entry in
   `Slots` there plus the place that renders it (`slotItems` in `page-renderer.tsx` or
   `block-slot.tsx`).
   Forgotten: a type error on the contribution; an empty or missing description throws
   `MISSING_DESCRIPTION`, no contribution (or no `slots` in a JavaScript config) throws
   `NO_CONTRIBUTION`.
4. If part of it is interactive, put that part in a `'use client'` module of the plugin's
   directory that receives plain props, and add it to `CLIENT_ISLANDS` (see "Client islands").
   Forgotten: `client-boundary.contract.test.ts` fails until it is listed.
5. Add the plugin to `pluginCatalog` in `apps/web/src/plugins/catalog.ts`.
   Forgotten: `Forgotten: step 5 of "Adding a plugin"`; two plugins with one id throw
   `DUPLICATE_ID` there.
6. Enable it on a route: add it to `createPluginHost([...])` in `apps/web/src/app/<route>/plugins.ts`
   (create that file for a route that has none). Never import a plugin from anywhere else.
   Forgotten: nothing renders, by design. Imported elsewhere: `bundle.contract.test.ts` fails
   with `Forgotten: step 6 of "Adding a plugin"`, naming the route.
7. Style it in `apps/web/src/styles/globals.css` with the tokens (see "Design tokens"), then run
   `npm run verify`.

## Client islands

`'use client'` marks a module and everything it imports as client code. Rules:

- Only a block's or a plugin's interactive part is an island, and it receives plain data as props
  (two strings for `AddToCart`, `ShareButton` and `PublishButton`; none for `Checkout`), never a
  server module. A Server Component may
  pass it rendered markup as a prop (`PanelTabs` receives each panel as `content`).
- The browser runtime's composition root is a client module too: `BrowserCart`
  (`apps/web/src/cart/browser-cart.tsx`) builds the cart once and provides it through
  `CartContext`; it takes only `children`, so the page under it stays server-rendered. So is
  `WorkspaceViewProvider` (`apps/web/src/workspace-view/workspace-view.tsx`), the root of the
  address bar: `PageRenderer` wraps the workspace in it.
- A server module that must never reach a client bundle starts with `import 'server-only'`
  (`content.ts`, `catalog.ts`, `registry.ts`, `load-block.ts`, `get-page.ts`, `is-preview.ts`).
- `apps/web/src/client-boundary.contract.test.ts` follows the value imports, dynamic `import()`
  and `require()` of every `'use client'` module (relative paths and `@afa/*` exports) and fails,
  with the chain, on `server-only`, `next/cache`, `next/headers` or `node:*`. It stops at a
  `'use server'` module: an island may import a Server Action (it gets a reference, not the
  code). A function-level `'use server'` does not count: that module is followed.
  Forgotten: it also pins `CLIENT_ISLANDS`, so a new `'use client'` file fails until it is listed
  there in the same change.
- The same walk fails on a read of `process.env` other than `NEXT_PUBLIC_*` (see "Security
  rules").

## Remotes (Module Federation 2)

A remote is another team's app that contributes blocks to the registry at run time. The page
builder loads it on the server, with the Module Federation runtime only: Next.js 16 builds with
Turbopack, which has no Module Federation plugin, and `@module-federation/nextjs-mf` does not
support the App Router. The remote is built with Vite 8 and `@module-federation/vite`.

- The contract is versioned in the name of the expose: `./blocks-v1` exports `blocks` (block
  definitions) and `views` (one Server Component per type). A change the host cannot read is a
  new expose served beside the old one, never an edit of `./blocks-v1`.
- A remote owns the namespace of its name: `reviews` owns every type `reviews-*`, and nothing
  else. `federateRegistry` throws `NAMESPACE_TAKEN` when two namespaces overlap or a local type is
  inside one, and `apps/web/src/remotes/remotes.ts` calls it when it loads, so `next build` fails
  ("Failed to collect configuration"), never a page.
- Before any remote code runs, the host reads `mf-manifest.json` (`readManifest`: the entry a file
  at the root of the remote's folder, every declared asset a path inside it; this bounds what the
  manifest says, not what the remote's code imports once it runs) and negotiates (`negotiate`):
  the entry is an ES
  module, the expose exists, `react` and `react/jsx-runtime` are shared singletons the host's
  version satisfies, every other shared module is taken from the host or kept as the remote's
  own copy. The MF runtime alone would only warn about an out-of-range singleton
  (`mf-runtime.characterization.test.ts`).
- After loading, the host admits the module whole or not at all: `admitRemoteBlocks` (the rules
  of a local block, through `defineBlock`, plus the namespace, a description and no loader;
  every field read once into the host's own copy, the schema's `validate` included) and
  `admitRemoteViews` (one function per type). A remote block whose schema answers props that are
  not plain data falls back on its own, never the page (its result crosses a cache).
  Admission checks shape, not intent: a remote runs on the server with the server's privileges,
  so only remotes the team deploys are listed in `REMOTES` (`apps/web/src/remotes/remotes.ts`),
  each from a folder named by `AFA_REMOTE_<NAME>`, never from content or a request.
- Every failure (no folder, a manifest it cannot read, a disagreement, an entry that throws or
  does not answer in 5 s, a module it does not admit) is a remote the page builder runs without:
  one `[remote-unavailable]` line, and each block of its namespace falls back as
  `remote-unavailable` (a note in development, nothing in production). A detail names a built-in
  class or a system code (`kindOf`), never a message or a name the thrower chose.
- `resolveStoredBlocks` and `RemoteBlockView` are `'use cache'` and tagged `remote:<name>`: a
  release of a remote expires what it resolved and rendered by one tag, and loading a remote
  (which calls `Date.now()` in Module Federation's runtime) stays inside a cache scope during a
  prerender. A fallback inside them is reported when the entry is filled, not on each request.
- The remote's own CI runs `blockContract` (`@afa/registry/testing`) on every block it exposes,
  the host's admission, and its built output (`build.contract.test.ts`: the manifest reads, it
  negotiates, no loaded file carries React, at most its byte budget). The host's CI resolves the
  content it stores in each namespace with the remote as built (`remote-content.contract.test.ts`).

## Consumer pacts

The host's CI resolves its content against the remote as built (`remote-content.contract.test.ts`),
but only after a release: the remote's own CI never saw the content. So the provider keeps the
pact of each consumer beside its code, `apps/reviews-remote/consumers/<consumer>.pact.json`: every
block the consumer stores in the remote's namespace, raw, and where (`<page>/<block id>/<published
or draft>`). `consumers.contract.test.ts` runs `consumerPactContract` (`@afa/registry/testing`)
on each pact: every stored block resolves with this release (through its migrations) and has a
view, and a failure names the consumer and the place. The host keeps its pact equal to its
content (`pactOf` in `apps/web/src/remotes/__testing__/pact.ts`).

- A pact is the consumer's: the provider never edits it to make a release pass. A failing pact
  means a new version with a migration, or a conversation with the consumer.
- It checks that a stored block resolves and that its type has a view, not that the view renders
  it: a view that throws on a stored block is a fallback in the host, not a failure here. It
  verifies `./blocks-v1` as the test imports it; that the build exposes it under that name is
  `build.contract.test.ts`'s check. The host selects the blocks of the pact with the federated
  registry (`remoteOf`), the same selection its own resolution check uses.
- It records what is stored, not every use: props a consumer could send and never stored are not
  in it. A consumer that writes blocks at run time (an editor, a model) records examples of what
  it writes.

## Adding a remote block

In the remote's app (`apps/reviews-remote`). Strict TDD: write each test first.

1. Write `src/blocks/<type>/<type>.test.ts` first, with a type in the remote's namespace
   (`reviews-<name>`): valid props resolve, each invalid case falls back with its issue path.
2. Write `src/blocks/<type>/index.ts`: `defineBlock({ type, version: 1, schema, description })`,
   with no `load`. Then its view, test first (`view.test.tsx`, `renderToStaticMarkup`), a Server
   Component that takes `{ props }`.
   Forgotten (a loader, no description, a type outside the namespace): `remote.contract.test.ts`
   fails on the host's admission, naming the reason.
3. Add its valid and invalid examples to `EXAMPLES` in `src/__testing__/examples.ts`.
   Forgotten: `Forgotten: step 3 of "Adding a remote block"`.
4. Add the definition to `blocks` and the view to `views` in `src/blocks-v1.ts`.
   Forgotten: `remote.contract.test.ts` fails on a view without a block, or a block without one.
5. Run `npm run verify`. A published remote block is never edited: a new version migrates, as
   for a local block. The host shows a block once its content stores one
   (`remote-content.contract.test.ts` resolves it).

## Adding a remote

A new team's app. Follow "Adding a package" for the package itself (an app, layer `app`).

1. Create `apps/<name>-remote/` with a `vite.config.ts` like the reviews remote's: `name` is the
   remote's name, `exposes: { './blocks-v1': ... }`, `react` and `react/jsx-runtime` shared as
   singletons. Copy its `remote.contract.test.ts` and `build.contract.test.ts`, then add blocks
   with "Adding a remote block".
2. Add `{ name: '<name>' }` to `REMOTES` in `apps/web/src/remotes/remotes.ts`, and build the
   remote before the web app in the root `build` script.
   Forgotten: its blocks fall back as `unknown-type`; with a name whose namespace overlaps
   another, `NAMESPACE_TAKEN` at module load.
3. Once the content stores one of its blocks, record the pact: what the host stores in the
   remote's namespace, in `apps/<name>-remote/consumers/web.pact.json`, verified by the remote's
   `consumers.contract.test.ts` (see "Consumer pacts").
   Forgotten: `remote-content.contract.test.ts` fails with
   `Forgotten: step 3 of "Adding a remote"`, printing the pact to write.
4. Set `AFA_REMOTE_<NAME>` to the folder of its release wherever the web app runs. Run
   `npm run verify`.

## Core boundaries

Each core states its rule as data in its `boundaries.contract.test.ts`, and
`coreBoundaryContract` (`tooling/core-boundary-contract.ts`) runs it over every module of every
subfolder of its `src/` (tests apart, and `testing/` and `__testing__/` at the root of `src/`
only: a `testing/` folder deeper down is code like any other; `blocks/` of the registry and
`build.ts`/`cli.ts` of tokens outside by the rule). A rule over a `testing/` folder keeps its tests
in (`withTests`). A relative import may move between folders but never leave the folder the rule
covers.

- Imports: relative only in `plugins`, `cart`, `federation`, `url-state`, `sync`, `agent` and
  `telemetry`;
  relative and `import type` from `@standard-schema/spec` in `registry` and `server-functions`;
  relative and `../generated/` in `tokens`; `react` and relative in `ui`; `@afa/cart` and
  relative in `apps/cart-api`. A `testing/` folder adds `vitest` (and `fast-check` in
  `url-state`) and the core. Dynamic `import()` and `require()` count as imports (`importsOf` of
  `tooling/client-boundary.ts`).
- Runtime-free: `registry`, `plugins`, `cart`, `federation`, `url-state`, `sync`, `agent` (the
  model, the clock and the tools are arguments) and `telemetry` (the clock, the ids and the
  exporter) name no global of one runtime (`process`,
  `window`, `localStorage`, `fetch`, `crypto`, `setTimeout`, `globalThis`, `Date.now`,
  `new Date()`, `Math.random`, `import()`...; `url-state` adds `URL` and `URLSearchParams`).
  `runtimeGlobalsIn` (`tooling/core-boundary.ts`) reads the Oxc AST, so a string, a comment, a
  property (`port.fetch`), a key and a type are not reads; an enum, a namespace, a parameter
  property and `export =` are code, and are read. `declare const localStorage` is a finding: an
  ambient declaration claims the global exists. A name the module declares (a parameter `fetch`:
  a port) is not a global anywhere in that module, and the `Function` constructor reaches the
  global object unseen: both are pinned as blind spots in `core-boundary.test.ts`. The guard is
  there for mistakes; review is there for the rest.
Forgotten: the package's `boundaries.contract.test.ts` fails, naming the file and the import, or
the file, the line and the global.

## Workspace boundaries

The packages of the workspace form a graph, and `tooling/workspace.contract.test.ts` holds the
graph the modules write to the graph the repository declares (`loadWorkspace` and the checks of
`tooling/workspace-graph.ts`, all pure functions over the sources):

- Declared dependencies. A module imports only what its `package.json` declares: `dependencies`
  or `peerDependencies` in source, also `devDependencies` (its own and the root's shared tools)
  in a test or test support (`*.test.ts`, `__testing__/`, `testing/`), and its own
  `devDependencies` in a build config at its root (`apps/reviews-remote/vite.config.ts`). npm hoists every
  dependency to the root `node_modules`, so an undeclared import resolves until the package that
  declares it drops it. The root's modules (`tooling/`, its config) may import its own
  `devDependencies` and any workspace package.
- Exports only. Another package is imported by its name and a subpath of its `exports`
  (`@afa/cart/testing`), never by a path. A subpath the package does not export, and a relative
  path that leaves the importer's package (`../../packages/cart/src/cart`), are findings: the
  second is the deep import no `exports` map stops. A test may reach the repository `tooling/`.
  A test-support export (`@afa/cart/testing`, any file under `testing/` or `__testing__/`) is
  imported by tests only: it imports `vitest`, which no shipping module may carry.
- No stale manifest. A workspace package a manifest declares is imported by some module of the
  package: the manifests are the graph npm, the CI and a reader see.
- No cycles between packages.
- Layers. `tooling/architecture.ts` places each package in a layer (`LAYERS`) and says what each
  layer may import (`MAY_DEPEND_ON`): `core` (registry, plugins, server-functions, tokens, cart, federation, sync, agent, telemetry)
  imports no workspace package, `view` (blocks-react, ui) imports `core`, `comparison`
  (cart-effect) imports `core`, and `app` (web, cart-api, reviews-remote, registry-mcp) imports `core` and `view`. Nothing
  imports an app or `@afa/cart-effect`. Type-only imports count: they couple the packages.
  Changing a row of `architecture.ts` is an architecture decision; it goes in its own commit with
  the reason.

Inside a package, its `boundaries.contract.test.ts` still decides what each module may import
(see "Core boundaries"): the workspace contract governs the edges between packages, not within.

## Adding a package

Strict TDD applies to the package's code. `tooling/workspace.contract.test.ts` names what you
forgot.

1. Create `packages/<name>/package.json` (or `apps/<name>/`): `"name": "@afa/<name>"`,
   `"private": true`, `"type": "module"`, an `exports` map with every public subpath (a package
   no one imports, an app, has none), and exact versions. Run `npm install` to link it.
2. Give it a row in `LAYERS` of `tooling/architecture.ts`. A package that fits no layer is a
   design question for a person, not a new layer added on the way.
   Forgotten: `Forgotten: step 2 of "Adding a package"`, naming it.
3. Declare every package its modules import, in the right field.
   Forgotten: the contract names the module and the undeclared package, or the dependency
   declared only in `devDependencies`.
4. If it has a core that must stay framework-free, add its `src/boundaries.contract.test.ts`
   (see "Core boundaries") and the package's line there.
5. Run `npm run verify`. Nothing to add to CI: it runs `npm run verify`, and the contract finds
   the package through the root's `workspaces`.

## Client budgets

`apps/web/src/route-budgets.contract.test.ts` bundles, for every route of `apps/web/src/app`
(`appRoutes`), the `'use client'` modules its layouts and page reach (`routeGraph`) with Rolldown
(`bundleClient` of `tooling/route-bundle.ts`): one entry that keeps every export of each island,
minified, `NODE_ENV` set to `production`, `react`, `react-dom` and `next` external, and each
`'use server'` module replaced by a stub of its exported names. Then:

- the minified bytes are at most the route's budget in `ROUTE_BUDGETS`, the last line of the
  route in `route-budgets.ledger.ts` (see "Changing a route budget": 32768 B for `/` and `/care`,
  accepted by ADR-0006, and 20480 B for `/cart`; the framework is outside every budget), and the
  failure names the five heaviest modules;
- the budget is at most `MAX_ROOM` (6144 B) above what the route ships: a ratchet
  (`slackFindings` of `tooling/budget-ratchet.ts`). When the code shrinks, the test names the
  lower budget to write (what it ships plus half the room, in whole KiB), in its own commit;
- the client graph reaches no `.json` data file: data stays on the server, and an island gets
  the plain values it shows as props;
- the bundle names no absolute URL outside `CLIENT_ORIGINS` (none): links are rendered on the
  server.

The bundle is Rolldown's, not the one `next build` makes: the numbers are the app's code under a
production minifier, comparable between commits, not the bytes a visitor downloads.

## Changing a route budget

A budget changes only by appending a line to `ROUTE_BUDGET_LEDGER`
(`apps/web/src/route-budgets.ledger.ts`): `ROUTE_BUDGETS` is the last line of each route
(`budgetsOf` of `tooling/budget-ledger.ts`). Chapter 13's ratchet keeps a budget within
`MAX_ROOM` of what its route ships, so a raise lands in the change that needs it; the ledger keeps
the sum of the raises a decision: a budget may drift at most `MAX_DRIFT` (10%) above the last
budget a record accepted. Each raise of `/` was reasonable, and three of them doubled it.

1. Measure: `npm run measure:routes`, with the change in.
2. Append a line: `key` (the route), `budget`, `measured` (what it ships with the change),
   `date`, `owner` (the person who answers for the number) and `reason`. Never edit or insert a
   line: the ledger is the history. A lower budget needs only the line.
3. Run `npm test`. Past `MAX_DRIFT`, write a record ("Recording a decision") that accepts the
   new number or chooses another way (ADR-0006 lists them), cite it as `adr` on the line, and add
   it to the guard's `adrs`.
   Forgotten: `Forgotten: step 3 of "Changing a route budget"`, with the drift, the baseline and
   every budget since it.

Lines marked `backfilled` were written after the fact, from the commit they name: the drift rule
checks them only where a budget stands now.

## Adding a route

1. Create `apps/web/src/app/<route>/page.tsx`, rendering its page through `PageRenderer`.
2. If it enables plugins, its own `plugins.ts` (see "Adding a plugin", step 6).
   Forgotten: the plugin bundle proof fails for a route that reaches a plugin it does not enable.
3. Give it its first line in `apps/web/src/route-budgets.ledger.ts` (its budget, from
   `npm run measure:routes` and what the route will add; see "Changing a route budget").
   Forgotten: `Forgotten: step 3 of "Adding a route"`.
4. Give it a row in `PERFORMANCE_BUDGETS` of `apps/web/src/performance/budgets.ts` (its
   `ensureStatic` level and its built bytes, from `npm run build && npm run check:shell`) and
   export the same `ensureStatic` from its `page.tsx`.
   Forgotten: `Forgotten: step 4 of "Adding a route"`.
5. Run `npm run verify`.

## Performance budgets

Core Web Vitals are measured in a browser, and the field values (what visitors get) need real
visitors. This repository installs no browser, so its budgets are the architectural causes of
those metrics, checked where they can be checked without one:

- Static by declaration. Every page exports `ensureStatic = 'navigation'` (Next.js 16.4 route
  segment config): `next build` fails when a route needs request-time server rendering (uncached
  data, `cookies()`, a `'use cache'` scope that leaves the prerender). `performance.contract.test.ts`
  holds each route to its row, with the strictest level its layouts and page export. Draft Mode still renders the drafts on each request.
- Lives in the App Shell. `LIFE_PROFILES` are held to the profiles of the installed Next.js and of
  `next.config.ts`. The CMS can place any block on any page after the build, so no block
  with a loader may use a life that leaves the shell (`seconds`: a dynamic hole, rendered on each
  request). The contract checks every block of the registry, not only the seed's.
- The built shell (`npm run check:shell`, after the build): per route, the bytes of the static
  HTML, of the JavaScript it loads (`<script src>`, framework included; `noModule` scripts are
  reported apart) and of its CSS, within `PERFORMANCE_BUDGETS`; no Suspense boundary left
  waiting in the HTML (`<!--$?-->`, or `<!--$!-->` for one left to the client: content that
  arrives later and moves the page, the cause of most layout shift on these pages); no script or
  stylesheet from outside the build folder, whose bytes it cannot count; and every cache tag Next.js recorded for the route of a
  declared family. The tags come from the `.meta` file beside the HTML, Next.js's own format,
  not an API: a Next.js upgrade may need the reader changed.
- The client code of the app per route stays in `ROUTE_BUDGETS` ("Client budgets"): those are
  the app's own bytes; these are what the browser loads.

## The URL as a contract

A link people share (in a ticket, a chat, a bookmark, a CMS deep link) is a public API we cannot
see the callers of. The workspace view a link opens, which sidebar panel and which selected
blocks, is a typed, versioned query: `workspaceUrl` in `apps/web/src/workspace-view/workspace-url.ts`,
built with `@afa/url-state`.

- One state, one query. `encode` writes the version (`v=<n>`, none for version 1, which had no
  version key) and then each field that is not its default, in declared order; a set is sorted
  and without repeats; the defaults are the empty query, the plain path. A kind holds RFC 3986
  unreserved characters only (`A-Z a-z 0-9 - . _ ~`), so nothing is ever escaped and the longest
  query is known at definition (`codec.maxLength`, 601 for the workspace URL).
- Any query decodes, nothing throws. Over `MAX_INPUT_LENGTH` (2048) characters or `MAX_PARAMS`
  (32) pieces, empty ones included, or a version that is unknown, repeated or from the future (a
  link of a newer deployment, after a rollback): the defaults. An invalid or repeated field: its
  default, the rest of the link is kept. An unknown parameter, or a piece with a broken escape,
  is dropped. A migration that throws or answers something that is not a state (a getter that
  throws, a proxy, a sparse array) is `MIGRATION_FAILED` and the defaults. Each is an issue; an
  issue names a parameter only when it is a key of the version, never visitor text.
- What it writes, it reads: `createUrlCodec` refuses a version with more fields than `MAX_PARAMS`
  allows, a `maxLength` over `MAX_INPUT_LENGTH`, and a chain that does not count from 1. A kind's
  pattern has no flags (the snapshot pins its source only) and is tested whole, as
  `^(?:source)$`.
- A link of an older version goes through the migrations to the latest. `decode` gives the
  canonical query, and `WorkspaceViewProvider` writes it back with `replace` when the address bar
  holds another form of the same view (`canonicalize` in `control.ts`). That drops every
  parameter of someone else (`utm_*`, `gclid`) from the address bar after hydration: analytics
  that reads them must read them first, or the codec must declare them.
- Defaults never change: the empty query is every version's defaults, so `defineUrlVersion`
  throws `DEFAULTS_DRIFT` at module load when a migration of the old defaults is not the new ones.
- The address bar is a port (`UrlHistory`, `url-history.ts`), with two adapters chosen by feature
  detection (`urlHistoryOf`): the Navigation API, which hears every change of the current entry
  (`currententrychange`, also for a `pushState` of the Next.js router), and the History API, which
  hears only Back and Forward (`popstate`) and its own writes. Both write with
  `history.pushState`/`replaceState`, which the App Router integrates; never
  `navigation.navigate()` to a new query: unintercepted, it is a cross-document navigation, and
  Next.js 16.4.6 does not intercept it. Selecting a block pushes an entry (Back undoes it);
  opening a panel replaces it.
- The pages stay static: the view is read in the browser (`useSyncExternalStore`, with the empty
  query as the server snapshot), never from `searchParams` or `useSearchParams`. The static HTML
  is the default view; a link's view appears on hydration.
- The components read a `WorkspaceView` (`panel`, `selected`), never the query or its version:
  a new version changes `workspace-url.ts` and nothing else.

## Changing a URL

A shipped version is frozen. Strict TDD: write each test first and watch it fail.
`workspace-url.contract.test.ts` runs `urlContract` and names what you forgot.

1. Keep every released version as it is, exported as `<name>V<n>`.
   Forgotten (an edit): `Forgotten: a released version is frozen`, with the version. The
   snapshot describes the fields, not the migration: an edited `up` of a released version is
   caught only by the pinned links (step 4).
2. Define version `n + 1` with `defineUrlVersion({ version, fields, migrate: { from, up } })`.
   `up` receives a state of version `n` and returns one of `n + 1`; the old defaults must become
   the new defaults. A key never comes back after a version drops it: a new meaning takes a new
   key.
   Forgotten: a type error on `up`; `INVALID_MIGRATION` or `DEFAULTS_DRIFT` at module load; a
   reused key fails the contract with `a key keeps its meaning`.
3. Point the codec at it (`createUrlCodec(<name>V<n+1>)`) and append its entry, as
   `codec.describe()` prints it, to `RELEASED` in `__testing__/released.ts`.
   Forgotten: `Forgotten: step 3 of "Changing a URL"`.
4. Map the new state to the same `WorkspaceView` (`viewOf`, `withPanel`, `withBlockToggled`) and
   append links of the new version to `LINKS`, with the view each opens. Never edit a pinned
   link: its view is what people who clicked it saw.
   Forgotten: a changed meaning fails `reads the pinned link "<search>"`.
5. Run `npm run measure:routes` (the codec ships on every route) and `npm run verify`.

## Architecture tests

A guard is a test whose subject is the code base: it holds a rule no type expresses. Every guard
is listed in `GUARDS` of `tooling/guards.ts`, with its kind (`boundary`, `graph`,
`registration`, `budget`, `snapshot`, `suite`, `consumer`, `characterization`, `meta`), the rule
it protects, the section of this file that states the rule, and its proof: the test that plants
a violation and shows the guard fails on it (`null` where none does yet).
`tooling/guards.contract.test.ts` checks the guards as a system:

- every guard is listed, and every listed one exists: a file named as one
  (`*.contract.test.ts`, `*.characterization.test.ts`, a `*contract.ts` suite in any folder of
  `testing/`, `__testing__/` or `tooling/`) or one that writes a `Forgotten: step N` message;
- every `(AGENTS.md, "<section>")` a message points to is a heading of this file;
- each section is a heading of this file, and each proof exists;
- every `Forgotten: step N of "<section>"` that a test writes names a step this file has, every
  one this file quotes is written by some test, and each step quotes only its own message;
- no guard skips a test (`.skip`, `.todo`, `.skipIf`, `.runIf`, `.only`, `.fails`, also after
  `.concurrent`, `.sequential` or `.each`, and across the line breaks the formatter adds). A
  skip through the test context (`ctx.skip()`) or a computed key (`it['skip']`) is not seen.

Rules:

- A failure says what to do, not only what is wrong: `Forgotten:`, the step or the rule, and the
  file, line and name it found. A list of findings beats a boolean; `toEqual([])` prints them.
- A guard that reads a folder also checks that it found something (`finds` in
  `coreBoundaryContract`, "holds blocks of a remote"): a guard that checks no file passes forever.
- A guard is code: its logic is a pure function in `tooling/` or `testing/`, tested with planted
  violations (`__fixtures__/`, or source strings). A contract suite is proven by
  `*.planted.test.ts` files: implementations with one bug each, run by `tooling/planted.test.ts`
  in a child Vitest (`tooling/planted.vitest.config.ts`; the root config leaves them out), which
  pins which tests each bug fails. A bug the suite does not catch is pinned too, with the reason.
  `coreBoundaryContract` itself is proven the same way, on a planted core
  (`tooling/core-boundary-contract.planted.test.ts`).
- A guard's own code is mutation tested (`npm run mutation`): a surviving mutant is a way to
  break the guard that no test notices. Kill it with a planted case, or delete the code it
  mutated if no input can tell the difference (an equivalent mutant), or leave it named in the
  change. The `*.planted.test.ts` runs happen in a child process, which Stryker's mutants do not
  reach: they prove the suites, not the guards' code.
- A guard that is wrong is fixed, never skipped: a false positive becomes a planted case that
  must stay quiet; a rule that changed is an edit of the rule's data (`LAYERS`, a `CoreRule`, a
  line of `route-budgets.ledger.ts`) in its own commit with the reason, and its decision record.

## Adding a guard

Strict TDD: the planted violation is the first test.

1. Write the check as a pure function (in `tooling/`, or a package's `testing/` for a suite) and
   test it first with a planted violation and a planted look-alike that must stay quiet.
   Forgotten: nothing proves the guard can fail; its `proof` in `GUARDS` stays `null`.
2. Write the guard file (`<name>.contract.test.ts`, beside what it guards) with a message that
   says what to do, and quote that message in the step of this file it enforces.
   Forgotten (a quoted message no test writes, or the reverse): `guards.contract.test.ts` names
   the step.
3. List it in `GUARDS` of `tooling/guards.ts`: kind, what it protects, the section here, the proof,
   and in `adrs` the record of the decision it holds ("Recording a decision"): a new guard with
   no record raises `guards-without-adr`, which the ratchet refuses.
   Forgotten: `Forgotten: step 3 of "Adding a guard"`, naming the file.
4. Run `npm run verify`.

## Observability

One trace per user interaction, across the browser, the server function and what it calls. The
tracer is the app's own port (`@afa/telemetry`); OpenTelemetry is the wire format at the server's
edge (`toOtlp`), not a dependency of the browser: its browser SDK bundles to about 48 KB, more
than a route's budget.

- A trace starts in the browser: `interaction cart.add` (`cartPortOf`, through `Interactions` of
  `browser-sync.ts`). A push (`sync.push`) continues the trace of the oldest interaction it
  carries, a retry too, links the other interactions of its batch, and sends its `traceparent`
  to the `syncCart` action as a second argument. The interaction's sampling decision is the
  push's and the server's: a trace is whole or absent. `serve` runs every server function through
  `tracedCall` (`server_function <name>`), which continues that trace when the value reads as one.
- The context is an argument, never ambient state: a browser has no async context
  (`AsyncContext` is a TC39 proposal), and a Server Action's request is the framework's. A
  `'use server'` export may pass a second parameter on as it came:
  `return serve(serverFunctions.<name>, <param>, <trace>);` (`server-boundary.ts`).
- The traceparent is untrusted input: anything that is not exactly the W3C format (version 00
  of 55 characters, lowercase hex, ids not all zero, at most 512 characters read) starts a new
  trace. A header is written only from a checked context.
- Redaction is a contract, not a filter: `ATTRIBUTES` lists every key a span, an event or a
  link may carry, with the shape of its value; a string value has no space and no `@`. A key off
  the list is a type error and is dropped at run time. No user id, no cart id (a bearer
  capability), no client id, no input, no message: an error is its class (`error.type`). Span
  names are `<operation>[ <identifier>]`, event names an identifier.
- Errors and fallbacks are not sampled; traces are. `record` keeps an incident (`tracedCall`), a
  block, remote or plugin fallback (`fallback-events.ts`) and a sync reset whatever the sampling,
  in the trace they belong to. An incident's log line names its trace.
- The browser samples `BROWSER_SAMPLE_RATE` (0.1) of new traces; a child keeps its parent's
  decision, and every service decides the same for one trace id. The server samples every new
  trace in development and `AFA_TRACE_SAMPLE_RATE` (default `SERVER_SAMPLE_RATE`, 0.1) in
  production. A caller's sampled flag is a claim (`remote: true`): the server records the span
  only if its own rate agrees on the trace id, so its rate is at least the browser's (pinned in
  `telemetry-budget.contract.test.ts`).
- Telemetry never changes an answer: an exporter that throws or rejects loses its batch
  (counted in `stats()`), a port that throws gives a span that records nothing, and `tracedCall`
  answers what the server function answers if the tracer itself throws.
- Everything is bounded: the queue (`maxQueue`), a batch (`maxBatch`), events and links per span,
  the interaction contexts the browser keeps (one outbox), a beacon (`MAX_BEACON_BYTES`, 32 KiB;
  the largest span the tracer can make, 31,027 B, fits one), the ingest body (the same 32 KiB)
  and the spans of one request (`MAX_WIRE_SPANS`).
- The browser's spans leave in beacons (`navigator.sendBeacon`) to `/api/telemetry`, a Route
  Handler that reads them as untrusted input (`ingestTelemetry`: a `Sec-Fetch-Site` other than
  `same-origin` is refused; `spansFrom`: every field checked, the allow-list applied again, no
  server kind, no `server_function` or `incident` name) and queues them in the browsers' relay
  (`forward`, under the tracer's bounds), exported as `service.name` `afa-browser`.
- The server exports OTLP/JSON to `AFA_OTLP_TRACES_URL` (an http or https URL without
  credentials) or, without it, one `[trace <service>]` line per span.
- No telemetry in `instrumentation-client.ts`: Next.js runs it on every route, outside the route
  graph the budgets measure. The browser's tracer is reached from the root layout's cart, inside
  the budget.
- A model call goes through `traceModelCall` (`chat <model>`, the `gen_ai.*` attributes, tokens,
  `afa.gen_ai.cost_micros` from a price the caller passes). The prompt and the answer have no
  attribute to go to.
  The agent's `ModelPort` gets it through `tracedModel` (`apps/web/src/ai/traced-model.ts`), a
  decorator `liveModel` applies with the price of `provider.ts`; `traced-model.test.ts` runs
  `composePageWithAgent` through it and finds the run unchanged.
- `telemetry.contract.test.ts` runs every server function, the traced push and every fallback
  reporter against an in-memory exporter; `telemetry-budget.contract.test.ts` pins the sample rate
  and the largest span.

## Adding a span

Strict TDD: write each test first and watch it fail, with `memoryExporter` and `manualClock`
from `@afa/telemetry/testing`.

1. Name it `<operation>[ <identifier>]` (`interaction checkout.set`, `chat <model>`), and pass the
   parent's context when there is one: a request to another service carries
   `formatTraceparent(span.context)`.
   Forgotten (a name with free text): the span is exported as `invalid_name`.
2. Set only attributes of `ATTRIBUTES`. A value the list cannot hold (a message, an id of a
   person) stays out of telemetry; a new key is a row there with the narrowest kind, decided in
   review.
   Forgotten: a type error on the key; at run time the key is dropped and counted in `dropped`.
3. End it once, with `error` only when the operation failed (`INTERNAL`, a network error), not
   for a domain answer. Use `tracer.record` for what must be kept whatever the sampling.
4. If the browser makes it, run `npm run measure:routes` (the tracer ships in every route) and
   `npm run verify`: `telemetry.contract.test.ts` holds every exported field to the list.
## Decision records

Every decision a guard holds has a record in `docs/adr/` (`NNNN-<slug>.md`, numbered from 0001
with no gap): a front matter with `id`, `title`, `status` (`proposed`, `accepted`,
`superseded`), `date`, `owner` (a person: who to ask, and who can say no), `guards`, and
`supersedes` or `superseded-by`; then the sections Context, Decision and Consequences. A guard's
row in `GUARDS` names the records it holds (`adrs`). `tooling/adr.contract.test.ts` holds the two
to each other:

- an accepted record names at least one guard, each exists, is in `GUARDS` and links it back; a
  decision nothing holds stays `proposed`;
- a guard links only records in force: when one is superseded, its links move to its successor,
  which says `supersedes:`;
- every `ADR-NNNN` mentioned in the code, `AGENTS.md`, `README.md`, `README.es.md`, `docs/` or a
  skill exists.

Most guards are older than their records. `guards-without-adr` in `tooling/fitness.ts` counts
them and the ratchet lets the count only go down: a new guard comes with its record, and an old
one gets its record when someone next changes its rule. A record on `main` is never edited to
say something else: a new one supersedes it (`npm run review` lists a record a change edits or
deletes; no test can, since it would need the history).

## Recording a decision

1. Write `docs/adr/<next number>-<slug>.md` with the front matter and the three sections. The
   context says what forces the decision, with numbers; the decision says the rule; the
   consequences say what it costs and what it leaves open.
2. Name the guards that hold it in `guards:`, and add the record's id to their `adrs` in
   `GUARDS` (`tooling/guards.ts`). A new guard follows "Adding a guard" first.
3. Run `npm test`.
   Forgotten: `Forgotten: step 3 of "Recording a decision"`, naming the record or the guard
   that does not name the other.
4. A record that replaces another says `supersedes: ADR-NNNN`; the old one becomes
   `status: superseded` with `superseded-by:`, and its guards move their links. Its text stays.

## Evolving an API

A published API (an export of a package, a field of `defineBlock`, a token, a format that is
stored or linked) changes by expand and contract, never in one commit: some of its callers are
out of reach of a search (a remote built against an older version, a stored block, a link), and
they move when they move. A codemod moves the callers here; telemetry finds the others.

1. Expand: record the decision ("Recording a decision"), then add the new path beside the old
   one, test first, and mark the old one `@deprecated` with its replacement and the record. Both work. A caller outside the repository that uses the old path is
   reported when it does (`[remote-deprecated]` for a remote, from `deprecatedFieldsOf`).
2. Count what is left: a metric in `METRICS` of `tooling/fitness.ts`, with the old path, its exit
   (a fact anyone can check: no use here, then no run-time report for 30 days; never "in the
   next major version") and `uses`, which parses the modules to find each use. The old path's own
   code and tests are its keepers, not callers. Give it a line in `tooling/ratchet.json` at its
   count; `npm run fitness` prints every metric and every use, file and line.
   Forgotten: `fitness.contract.test.ts` fails with `<id>: measured, and not in tooling/ratchet.json`.
3. Migrate: a codemod for the uses it can prove from the source (`npm run codemod -- <name>`,
   built on the metric's finder, so it sees exactly what the metric counts), then the rest by
   hand. Small commits.
4. Lower the ratchet in the commit that removes uses: a count may only go down.
   Forgotten: `Forgotten: step 4 of "Evolving an API"`, with the number to write.
5. Contract: when the count is 0 and the exit holds, remove the old path, its metric and its line
   of the ratchet in one commit. The types can contract before the run time does: the callers
   that compile against this repository move first, the deployed ones when the reports stop.

`color.select-ink` (chapter 5) and the `component` of a block definition (chapter 16) went this
way.

## Reviewing a change

The same review for a person's change and an agent's. The guards and the tests check the code;
the review is for what they cannot check (ADR-0007).

1. Run `npm run review -- origin/main`: the branch since its merge base, untracked files
   included, as a reviewer should read it: decisions first (`DECISIONS` of
   `tooling/review-map.ts`), then the guards and their code under `tooling/`, then the rest; the
   decision records it edits or deletes; and how each count of `tooling/ratchet.json` moved
   (one that went up, or a metric removed before 0, is flagged).
2. A decision file (a record, `LAYERS`, `GUARDS`, the ratchet and the metrics, a budget, a
   threshold, this file, a skill, `.github/`) is reviewed by its owner (`OWNER`) through
   `.github/CODEOWNERS`, whose last line for each path names the owner; a new one goes in both
   lists.
   Forgotten: `Forgotten: step 2 of "Reviewing a change"`, naming the path.
3. A guard that changes in the same change as the code it guards is where a rule gets bent to
   make a test pass: read its diff before the code's. A count of the ratchet that went up, a
   `.skip`, a new `@ts-expect-error` or cast, a deleted test, an edited released file (a block
   version, a prompt, a URL version, a decision record) each needs its reason in the change.
4. Then the code, against the change's stated reason: each commit does one thing, passes on its
   own and says why. A change that does more than it says is split, not reviewed.

## Planned

Known gaps, left for later on purpose; do not work around them in a block:

- A real auth session. The only principal is the draft-mode editor (the preview secret's cookie):
  one role, no user id, no expiry of its own. A `Session` adapter over the auth library replaces
  `draftModeSession`, and the policies read its roles.
- A rate limiter. `RATE_LIMITED` is a code of the contract and a policy may answer it, but no
  policy counts calls yet (a store shared by the instances: Redis, a KV, the edge).
- Generative UI: no route or server function runs `composePageWithAgent` yet, and no editor
  screen shows its draft; the evals and the MCP server are its only callers. A server function
  with the draft-editor policy, a per-editor rate limit and a spend limit per day would expose it.
- Generative UI: the eval cases are hand-written in the format the recorder writes, not recorded
  from a live model (no key in this environment), so the latency and cost the replayed evals
  check are numbers a person wrote. `npm run eval:live` and `EVAL_RECORD=1` are untested against
  the live provider; the first live run should add a `.live.json` for every case.
- MCP: the server keeps no state between calls, so `maxBlocks` and `maxCalls` (limits of a draft)
  do not apply over MCP: each call is admitted alone. It writes nothing, so a host that calls a
  block tool a thousand times gets a thousand validated blocks back and nothing else.
- Generative UI: no prompt caching and no streaming (`generateText` per step). The live model is
  traced (`tracedModel`, chapter 15: a `chat <model>` span per call, with tokens and cost), but a
  run has no parent span yet: `composePageWithAgent` runs in the evals only, and the request that
  will run it (a server function) passes its span's context as `parent`.
- MCP: the registry server speaks stdio only. Served over HTTP it needs authorization (the MCP
  spec's OAuth profile) and the same rate limit as the server functions.
- MCP: the preview app shows each admitted block as its tag and its text summary (`summary`
  of the definition), not the React view: rendering the views there would need the loaders'
  ports (the catalog) and the design tokens in the app's HTML.
- `serverActions.allowedOrigins` and `bodySizeLimit` keep their defaults (same origin, 1 MB).
  Next.js lets a request without an `Origin` header through with a warning (seen with `curl`
  against `next dev`); a deployment behind a proxy sets `allowedOrigins`.
- The React taint APIs (`experimental_taintObjectReference`, `experimental_taintUniqueValue`):
  experimental, absent from stable React 19.3.1, and `experimental.taint` switches the app to the
  experimental React channel. Revisit when they are stable.
- `importsOf` parses each module with Oxc (`rolldown/parseAst`), so a comment or a string that
  spells an import is not one, and a module it cannot parse fails the check. A computed import
  (`import(name)`) is still not followed. The other static checks of `tooling/` read source text
  with regular expressions: an export built by a function call or a `process.env` read through an
  alias is not seen. Each fails closed where it can (a computed `process.env[name]` counts as a
  read of the whole object; a delegation the formatter wraps over several lines is not "only
  delegates").
- Telemetry: no rate limit on `/api/telemetry` (see "A rate limiter"), and the browser's clock
  is taken as it comes: a span's times are the visitor's, checked only for order and length.
- Telemetry: head sampling only. A trace is kept or not when it starts; keeping every slow or
  failed trace (tail sampling) needs a collector that holds whole traces before deciding.
- Telemetry: spans only. Metrics (a count of resets, of fallbacks per reason) and logs as an
  OpenTelemetry signal would come from the same allow-list; today the backend counts spans.
- Telemetry: a flush waits on an `unref` timer, so a process that ends (`next build`) drops what
  is queued; build-time fallbacks keep their log lines. On a serverless host a timer may never
  fire: flushing after the response (`after()` of Next.js, `waitUntil`) closes it.
- Telemetry: no headers for the collector (most hosted ones want an API key); an
  `AFA_OTLP_TRACES_HEADERS` read on the server would add them.
- Telemetry: a caller can still choose trace ids the server's rate samples; the rate limiter
  bounds what that costs.
- Telemetry: the dev-time check of `slotItems` (a render that returned an async component) logs
  its fallback only; it is not recorded.
- Telemetry: `quoteCart` and `publishBlock` start their traces on the server; the checkout and the
  publish button do not send a `traceparent` yet.
- A structured logger and an error tracker for incidents. `reportIncident` writes the redacted
  incident to `console.error`; the classes of an error's `cause` chain are not logged yet, and a
  thrown value that is not an Error (or an Error from another realm) is logged by its type only.
- Mutation testing: `tooling/workspace-graph.ts` (chapter 8) keeps 75 surviving mutants; the
  ones chapter 13 met were killed in `core-boundary.ts` and `guard-inventory.ts`, whose remaining
  survivors are equivalent mutants (a default no caller passes, a check repeated by its caller).
  `consumerPactContract` is reported as not covered: Stryker counts no test for code that runs
  while Vitest collects the tests. Stryker 10.1.1 calls `ts.parseConfigFileTextToJson`, which
  TypeScript 7 does not ship; `stryker.config.mjs` names a tsconfig that does not exist so the
  step is skipped.
- Guards with no proof yet (`proof: null` in `tooling/guards.ts`, ten of them): the registration
  contracts of blocks, their views, plugins and cart adapters, `.mcp.json`, the cache tag limits,
  the token and prompt snapshots, the price list suite and the Module Federation
  characterization. A proof is only checked to exist, not to exercise its guard.
- Next.js 16.5.0 is published (2026-12-02); the repository stays on 16.4.6, which no advisory
  lists as affected, until the slice that upgrades it.
- Field Core Web Vitals (LCP, INP, CLS at the 75th percentile of real visits): no reporter yet.
  `useReportWebVitals` sending to an endpoint, with the budgets of "Performance budgets" read at
  p75, comes with the traces of chapter 15. No lab run either: Lighthouse needs a browser.
- The catalog webhook trusts its secret alone: no signature over the body, no timestamp against
  replays, no rate limit (see "A rate limiter"). A replay only expires tags again.
- A CDN in front of `next start` caches by `s-maxage` (3600 s for `/`, from the `hours` life of
  its grid) and is not purged by `revalidateTag`: a deployment behind one purges it from the
  same mutation, or keeps `s-maxage` short.
- Tags the contract does not see: `fetch(url, { next: { tags } })` and `unstable_cache` (the app
  uses neither), and a `tagScope` call outside its scope's function (the contract checks the
  module, not the enclosing function).
- The shell check counts the scripts in the HTML: a script that `next/script` injects after load,
  or a chunk loaded later by `import()`, is not in it (the app has none of either).
- Content published after the build is not checked by `next build`: `ensureStatic` validates the
  pages it prerenders. The life contract covers every block type the CMS can place; what Next.js
  does when a revalidation of a static route meets request-time data was not run.

- A redaction hook for `FallbackBlock.raw`: a fallback keeps the stored input (also for a load
  fallback), which may carry personal data. `reportFallback` logs only the reason; a custom
  `onFallback` must do the same until the hook exists.
- Tighter `toolCallToBlock` typing: it returns `{ type: string; version: number }` instead of the
  registered union.
- Next.js 16.4.6 logs `Unexpected cache miss after cache warming phase during prerendering` on
  requests in Draft Mode (the cache keys are deterministic; Draft Mode stores nothing, so the
  final phase misses). The draft renders correctly. Revisit on the next Next.js release.
- The TanStack Start version of the renderer (composite components) that the chapter compares.
- AI blocks that stream through the same Suspense boundaries. `admitToolCalls` already yields
  each block as soon as it is admitted; the renderer does not consume it yet.
- Plugins enabled per page from the CMS. Enabling is static (a route's `plugins.ts`), because only
  a static import decides a bundle; a CMS flag could only switch off plugins its route already
  ships. A runtime toggle would filter the host's ids before `render`.
- A run-time check of slot names: slots exist only as types, so a plugin written in JavaScript
  may name a slot nothing renders (it is ignored). A host that loads third-party plugins would
  pass its slot names to `createPluginHost` and reject unknown ones.
- A browser test of `<Activity>` keeping a hidden panel's state. The unit suite has no DOM and the
  repository installs no browser; the behaviour is React's (react.dev, `<Activity>`), and the tests
  check what the page builder owns: which panel is visible and what the server HTML holds.

- Route groups (`(group)`), parallel routes and `loading.tsx`/`template.tsx` are not followed by
  `appRoutes`: the app has none. A route that adds one extends it in the same change.
- The framework's own client code (React, the Next.js runtime) has no budget: it is shared by
  every route and moves with the framework version. A budget on the real `next build` output
  (its client reference manifest and chunks) would cover it, at the price of reading files whose
  format is not a public API.

- A browser test of the popover (placement under its trigger, flip near an edge, Escape and a
  click outside, focus back on the trigger) and of the share result's View Transition. The
  repository installs no browser; `next build` and the server markup are the gates.
- The close animation of the popover runs only where `overlay` can be transitioned (web-features
  3.48.0: Chrome and Edge 117, not Baseline). Elsewhere it closes at once.
- Anchor positioning is Baseline newly available for what `Popover` uses since 2026-02-24, the
  date of `position-area: block-end`, the value the `@supports` test and the placement use
  (web-features 3.48.0, `css.properties.position-area.block-end`: Chrome and Edge 144, Firefox
  148, Safari 26). `span-inline-start`, `position-try-fallbacks` (`flip-block`, `flip-inline`)
  and the implicit anchor of `popovertarget` are Baseline since 2026-01-13. The
  `anchor-positioning` feature as a whole is not Baseline yet.
- `themeColor` in the root layout reads the `registry` brand only and follows
  `prefers-color-scheme`, not `data-theme` or `data-brand`: the `<meta name="theme-color">` tags
  are static, chosen by a media query. A page that sets `data-theme="dark"` on a light system
  keeps the light browser chrome. A theme control would also update that meta tag.
- The run-time half of ADR-0005: `defineBlock` and `admitRemoteBlocks` still read a `component`
  from a caller without types (a remote built against an older registry). Its exit is 30 days in
  which no composition of a deployment logs `[remote-deprecated]`, and this repository has no
  deployment. The line is written once per composition (once per server process), so it has to be
  counted per process start where the logs are kept; a counter or a trace event would read
  better. Then the reading, `DEPRECATED_FIELDS`, the keepers and the `block-component` metric go
  together.
- The budget ledger is append-only by rule, not by test: a test sees only the file as it is, so an
  edited or deleted line, a `measured` that was never measured and the lines of a removed route
  are the review's to catch (`npm run review` shows the ledger under Decisions).
- The rest of DTCG 2025.10: composite types (typography, shadow, border, transition, gradient,
  stroke style, cubic Bézier), colour spaces other than `srgb` (OKLCH, Display P3), `$ref` JSON
  Pointers inside a value, `$extends` and `$root` (`UNSUPPORTED_FEATURE`), and inline sets or
  modifiers in a resolver's `resolutionOrder`. Each is a named issue today, never silently
  dropped.
- A control that sets `data-theme` and `data-brand`. The CSS and the types support both; the app
  follows `prefers-color-scheme` and uses the default brand.

- Cart: atomic saves at the edge. A key-value store has no compare-and-swap, so two saves of one
  cart in flight at once can both succeed (`kvCartRepository`); a store with a conditional write
  (a database row with a version column, one single-writer object per cart) closes it.
- Sync: tabs. Each tab has its own engine, client id and outbox record
  (`afa.sync.<cart>.<client>`); a tab that starts adopts the records of the tabs before it and
  removes each one it adopted once its own is written, if it did not change in between
  (`browser-sync.property.test.ts` opens, closes and partitions tabs at random). Two tabs can still
  interleave between that check and the removal, and two open tabs both push what they share (the
  server answers the second as a duplicate). One engine per browser, a leader elected with the Web
  Locks API and the other tabs talking to it through `BroadcastChannel`, closes both.
- Sync: client marks. The receiver keeps the last `MAX_CLIENTS` (32) clients per cart, and each
  page load that changes the cart is a new client. A mutation applied, whose answer was lost and
  whose replay comes only after 32 other clients changed the cart, is applied again
  (`receiver.test.ts` pins it). The next page load replays the outbox first, so the window is a
  device left closed while others change the cart. Marks with a time to live in a durable store,
  or a client id per device, close it.
- Sync: islands. `AddToCart` shows the optimistic count when it is clicked and does not subscribe
  to the engine, so a rollback shows in the checkout, not on the button.
- Sync: the server copy lives in one process's memory (`memoryDocStore`, at most 1000 carts, the
  least recently used forgotten). A shared store with a conditional write replaces it; a client
  whose cart the server forgot sees it empty after its next pull.
- Sync: no rate limit on `syncCart` or `quoteCart` (see "A rate limiter"), and a cart id is a
  bearer capability, as at the edge.
- Sync: a browser test of the checkout (`useOptimistic` showing the estimate, the rollback). The
  unit suite has no DOM; the logic is in `checkout-state.ts` and the engine, tested without one.
- Sync: `CART_TOOLS` is not offered to `runAgent` yet: it needs the browser's engine, so the
  loop would run in the browser or send its mutations to the visitor's outbox.
- Cart: authorization at the edge. A cart id is a bearer capability (anyone who has it may change
  the cart); a real API checks a token through a port, as the `Session` of chapter 6.
- Cart: a browser test of the island (a click, the count read back after a reload, the reason
  when the storage is blocked). The unit suite has no DOM; the island's logic is in `cartPortOf`,
  tested without one, and its markup through `renderToStaticMarkup`.
- Cart: the edge worker is tested in Node with web-standard `Request` and `Response`; no
  deployment configuration ships with it.

- Remotes: a release reaches a running server only on a restart. The composition is built once
  per process and Node keeps every module it imported by URL; a release is a new folder, and a
  `remote:<name>` revalidation re-renders with the remote already loaded. A Route Handler that a
  remote's deploy calls (`revalidateTag('remote:<name>')`) and a composition keyed by the
  manifest's `buildVersion` would close it. `@module-federation/vite` has an SSR entry loader
  with `revalidate` and `maxAgeMs` for Vite hosts; this host is not one.
- Remotes: loaded from a local folder only. A remote over HTTP needs its files fetched and
  verified (a digest per release in `REMOTES`) before the runtime imports them.
- Remotes: a remote that failed stays out of a running process: no retry (a composition that
  threw is retried; one that loaded without the remote is kept). A page prerendered while the
  remote was unavailable keeps its fallback until it renders again: a rebuild or a revalidation
  of `remote:<name>`; a restart alone does not.
- Remotes: no CSS. A remote's view uses the host's classes (`testimonial__*`), which no contract
  checks; a remote stylesheet would come through the manifest's `css` assets.
- Remotes: no client islands. A remote's views are Server Components; an island would be
  federated in the browser too, with a route budget for it.
- Remotes: `RemoteBlockView` guards the body of a remote's view, not the components it returns:
  those render later, outside the `try`. A view that throws in production leaves its frame (the
  tag and the toolbar) with nothing in it.
- URL: issues are not reported. `decode` returns them and `WorkspaceViewProvider` drops them; a
  `record` of `UNKNOWN_VERSION` and `MIGRATION_FAILED` per release (the tracer of chapter 15 is in
  every route) would show links from a rolled-back deployment and a migration that refuses real
  links. It needs a release attribute in `ATTRIBUTES`.
- URL: the view of a link appears after hydration. The static HTML is the default view (no
  panel, no selection), and the browser shows the link's view on its first render. A route
  that must render a link's view in its HTML reads `searchParams` on the server, inside a
  Suspense boundary, with the same codec, and stops being fully static.
- URL: the codec's definition checks, with their messages, run in every visitor's browser (the
  codec is built when the module loads). A build step that emits checked codecs would remove them
  from the client.
- URL: a browser test of the address bar (a link opens its view, Back undoes a selection, the
  canonical query replaces a reordered one, both adapters). The unit suite has no DOM: the
  adapters run their contract against an in-memory tab that follows the HTML standard.
- URL: the canonical replace waits for a microtask after the effects of its commit, because the
  Next.js 16.4.6 router patches `history.replaceState` in an effect of `Router`, a parent, whose
  effects run after the provider's. A replace before the patch would leave the router's state
  (`__NA`, its tree) off the entry, and a later Back to it would reload the page. Traced in the
  router's source, not run in a browser: the browser test above should cover it.
- URL: a panel the URL cannot name (not a plugin id) stays open in `PanelTabs`' own state, and
  Back to a link with another panel does not close it until the next choice.

## Skills

- `.claude/skills/add-block/SKILL.md`: "Adding a block" and "Adding a loader to a block", as a
  skill.
- `.claude/skills/add-plugin/SKILL.md`: "Adding a plugin", as a skill.
- `.claude/skills/add-token/SKILL.md`: "Adding a token", "Adding a theme or a brand" and
  "Deprecating a token", as a skill.
- `.claude/skills/add-server-function/SKILL.md`: "Adding a server function", with the "Security
  rules", as a skill.
- `.claude/skills/add-cart-adapter/SKILL.md`: "Adding a cart adapter", with "The cart
  (hexagonal core)", as a skill.
- `.claude/skills/add-package/SKILL.md`: "Adding a package", with "Workspace boundaries", as a
  skill.
- `.claude/skills/add-remote/SKILL.md`: "Adding a remote block" and "Adding a remote", with
  "Remotes (Module Federation 2)", as a skill.
- `.claude/skills/change-url/SKILL.md`: "Changing a URL", with "The URL as a contract", as a skill.
- `.claude/skills/change-prompt/SKILL.md`: "Changing a prompt" and "Adding an eval case", with
  "Generative UI", as a skill.
- `.claude/skills/add-guard/SKILL.md`: "Adding a guard", with "Architecture tests", as a skill.
- `.claude/skills/add-cache-scope/SKILL.md`: "Adding a cache scope", with "Cache tags" and
  "Performance budgets", as a skill.
- `.claude/skills/add-span/SKILL.md`: "Adding a span", with "Observability", as a
  skill.
- `.claude/skills/evolve-api/SKILL.md`: "Evolving an API", with "Decision records", as a skill.
- `.claude/skills/record-decision/SKILL.md`: "Recording a decision" and "Changing a route
  budget", as a skill.
- Planned with its chapter: migrate a block version (its own skill once migrations carry data
  from the CMS).

## MCP

`.mcp.json` starts one server, `afa-registry` (`node apps/registry-mcp/src/bin.ts`, stdio): an
agent working in this repository reads the block catalog (`registry://catalog`) and tries a block
(`block_<type>`) against the real registry before writing a page or a fixture. It needs no key.
`apps/registry-mcp/src/mcp-json.contract.test.ts` holds the entry to a file that exists, and
`stdio.test.ts` starts it as a host does.
