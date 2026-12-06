# Advanced Frontend Architecture: the book's code

**English** | [Español](README.es.md)

This repository is the companion code of the book *Advanced Frontend Architecture* (Spanish
edition: *Arquitectura frontend avanzada*). Every code excerpt in the book comes from here: it
runs, it has tests and it passes CI. No code is written only for the page.

## The book

*Advanced Frontend Architecture* is on [Leanpub](https://leanpub.com/advanced-frontend-architecture),
where chapter 2 is a free sample, and on [Hotmart](https://go.hotmart.com/R108820564W). The
Spanish edition, *Arquitectura frontend avanzada*, is on
[Hotmart](https://go.hotmart.com/I108816977I). Articles based on the book live on the
[repository's site](https://rodrigocollins.github.io/arquitectura-frontend-avanzada/).

You do not need the book to read or run this code: the code is MIT, and `AGENTS.md` documents
every rule and every step.

## One system that grows

Across its 16 chapters, the book builds a single system: a typed page builder whose block registry
serves three producers, the CMS, experiments and an LLM. Each chapter adds a piece to this
repository and replaces nothing that came before.

| Chapter | Piece | Status |
| --- | --- | --- |
| 2. The typed component registry | `packages/registry` | Available |
| 3. A page builder on Server Components | `apps/web`, `packages/blocks-react` and the registry's loaders | Available |
| 4. Slots and plugins | `packages/plugins`, the plugins of `apps/web` and the bundle proof | Available |
| 5. The design system as a public API | `packages/tokens`, `packages/ui` and the styling of `apps/web` | Available |
| 6. The server-client boundary is a security boundary | `packages/server-functions`, the server functions of `apps/web` and the checks in `tooling/` | Available |
| 7. Hexagonal in the frontend: one domain, three runtimes | `packages/cart`, `apps/cart-api`, `apps/web/src/cart` and `packages/cart-effect` | Available |
| 8. Monorepos with real boundaries | `tooling/architecture.ts`, the workspace contract and the per-route budgets | Available |
| 9. Microfrontends with executable contracts | `packages/federation`, `apps/reviews-remote` and `apps/web/src/remotes` | Available |
| 10. The URL as a public contract | `packages/url-state` and the workspace view in `apps/web/src/workspace-view` | Available |
| 11. Server state, optimistic UI and sync engines | `packages/sync`, the mutations of `packages/cart` and the checkout of `apps/web` | Available |
| 12. Generative UI: the registry as a safe catalog for agents | `packages/agent`, `packages/registry/src/generative.ts`, `apps/web/src/ai` and `apps/registry-mcp` | Available |
| 13. Architecture and contract tests | `tooling/guards.ts`, the shared core contract, the planted tests, the remote's pacts and Stryker | Available |
| 14. Performance and caching as architecture | `apps/web/src/cache` and `apps/web/src/performance` | Available |
| 15. Frontend observability | `packages/telemetry` and the cart trace in `apps/web/src/telemetry` | Available |
| 16. Evolution without a big bang, and leadership in the age of agents | `docs/adr`, `tooling/fitness.ts`, the budget ledger, `npm run review` and the skills | Available |

Chapter 1 frames the system and adds no code.

## How to run it

You need Node 24 (`.nvmrc`).

```sh
npm ci
npm run verify
```

`npm run verify` runs, from the cheapest check to the most expensive: Biome (lint and format),
`tsc` with no emit, Vitest (behaviour tests, type tests with `expectTypeOf`, property tests with
fast-check and contract tests, 1,608 in all), the build (the reviews remote with Vite and the web
app with `next build`) and `npm run check:shell`, which measures the build output against each
route's budgets. You also have `npm run lint`, `npm run typecheck`, `npm test` and
`npm run build` on their own, and `npm run tokens` to regenerate the tokens.

## Stack

- Node 24 and npm workspaces (`packages/*` and `apps/*`).
- TypeScript 7.0.2, strict, with `noUncheckedIndexedAccess`, `exactOptionalPropertyTypes` and
  `verbatimModuleSyntax`. No `any`.
- Next.js 16.4.6 (App Router, Cache Components) and React 19.3.1.
- Vitest 5.1.2 and fast-check; Biome 2.6.9 for lint and format.
- Standard Schema, with zod 4.6.7 in the blocks (and valibot in one test).
- Vite 8.4.0 and Module Federation 2 for the reviews remote; Effect 4 in `packages/cart-effect`
  for comparison; Stryker for mutation testing of the guards.

## Today: `@afa/registry` (chapter 2)

- `defineBlock({ type, version, schema, summary, migrate })`: the props type of `summary` (and of
  each block's view) **is** the schema's `StandardSchemaV1.InferOutput`. There are no props
  interfaces written by hand. Until chapter 16, `summary` was called `component`.
- `createRegistry([...])`: registers the latest version of each block. `BlockDocument` and
  `PageDocument` are discriminated unions (type and version) derived from the registry.
- Versions with typed, chainable migrations (v1 → v2 → v3). `up` receives the validated output of
  the previous version, and its result is validated again with the new schema.
- `resolveBlock(raw)` and `resolvePage(raw)` validate (with async schemas too), migrate to the
  latest version and never throw: an unknown block, an unsupported version or invalid props become
  an audited fallback that keeps the reason and the original input.
- `toToolDefinitions(registry)`: exports each block's schema as a tool definition for an LLM,
  through Standard JSON Schema. If a library does not implement it, the block is left out and the
  catalog says why.
- The core depends only on the types of `@standard-schema/spec`. The examples use zod 4 and one
  test uses valibot to show that the registry does not depend on a particular library.

There are three example blocks in `packages/registry/src/blocks/`: `hero`, `product-grid` and
`testimonial` (with a migration from v1 to v2).

## Chapter 3: a page builder on Server Components

`apps/web` is a Next.js 16.4.6 application (App Router, React 19.3.1) with Cache Components
enabled. It renders a page from an in-memory CMS block by block:

- A block can declare a server `load(props, context)` in the registry, and its cache strategy,
  `cache: { tags, life }`. The registry still depends on neither React nor Next.js: it stores the
  function and the names, and the application applies them with `'use cache'`, `cacheTag` and
  `cacheLife`. `defineBlock` rejects a loader without a cache strategy.
- `PageRenderer` resolves the page with `resolvePage` and wraps each block in its own
  `<Suspense>`. Each block's data loads in parallel and is cached under the tag `block:<id>` plus
  the ones the block declares (`product:<id>`). A slow block delays only its own slot.
- Only the interactive part crosses into `'use client'`: the add-to-cart button, which receives two
  strings. A contract test follows the imports of each `'use client'` module and fails if it
  reaches `server-only`, `next/cache`, `next/headers` or `node:*`.
- An unknown or invalid block, or a failing loader, shows in development as an accessible note and
  is not painted in production. It is always reported, without the original input.
- Preview uses Draft Mode. Publishing a block calls `updateTag('block:<id>')` from a Server
  Action: that block expires and the others keep their cache.
- Content arrives through a port, `ContentSource`, with an in-memory adapter. There is no external
  CMS and no network.

To see it locally:

```sh
PREVIEW_SECRET=dev npm run dev
```

Open http://localhost:3000 and, for the preview, http://localhost:3000/api/preview?secret=dev.

## Chapter 4: slots and plugins

The page builder now has typed extension points, and plugins fill them without the host knowing
them:

- `@afa/plugins` (`packages/plugins`) depends on neither React nor Next.js. It exports
  `definePlugin`, `createPluginHost` and two empty interfaces, `Slots` and `Register`, which the
  application extends with module augmentation (declaration merging).
  `apps/web/src/plugin-host/slots.ts` declares three slots: `page.actions` (the page header),
  `block.toolbar` (each block's frame) and `sidebar.panels` (the sidebar tabs, each with its
  `label`). If a plugin contributes to a slot that does not exist, reads props the slot does not
  pass or leaves out a panel's `label`, the code does not compile. The type tests check it with
  `@ts-expect-error`.
- Contributions are always sorted the same way, by `order` and then by plugin id, whatever order
  the route enables them in. A property test checks it with fast-check. Two plugins with the same
  id throw `DUPLICATE_ID` when the module loads.
- Each contribution renders on the server by default. Only its interactive part crosses into
  `'use client'`, and it receives plain data: the share button and the notes panel.
- `host.render` never throws. If a `when` or a `render` fails, that contribution becomes a fallback
  reported the same way as a block's: an accessible note in development, nothing painted in
  production. In the browser, each contribution sits inside its own error boundary.
- The sidebar keeps each panel in a React 19 `<Activity>`. A hidden panel keeps its state: a
  half-written note is still there when you come back to its tab. The server HTML carries only the
  visible panel.
- Each route enables its plugins in its own `plugins.ts`. `/` enables four (`share`,
  `edit-in-cms`, `outline` and `notes`) and `/care` only two. A contract test walks each route's
  import graph and proves that it reaches, on the server and in the client bundle, only the
  plugins it enables: the notes panel does not travel with `/care`. The CMS link appears only in
  preview.

To add a plugin, follow "Adding a plugin" in `AGENTS.md` or the skill `.claude/skills/add-plugin/`.

## Chapter 5: the design system as a public API, on the platform

The application's visual identity (the book's: block frames, monospace tags, a selection blue
and a single orange accent) comes entirely from design tokens. `globals.css` no longer chooses
any colour: it only combines tokens.

- `@afa/tokens` (`packages/tokens`) keeps the tokens in the stable format of the W3C Design Tokens
  Community Group, DTCG 2025.10: primitives (`core.tokens.json`), one layer per brand (`registry`
  and `mono`) and one per theme (`light` and `dark`) with the semantic tokens as aliases. A
  Resolver module document (`tokens.resolver.json`) says in what order they combine.
- A small TypeScript compiler, without Style Dictionary, generates `generated/tokens.css` and
  `generated/tokens.ts`. The CSS keeps each alias as `var(--target)`: the base rule sets every
  token and the others (`[data-theme]`, `[data-brand]`, `prefers-color-scheme`) only what changes.
  The TypeScript gives typed names, each token's `var()` and its values per brand and theme; the
  layout uses them for the browser's `theme-color`.
- The compiler never throws: it returns each error with its code (`UNKNOWN_REFERENCE`,
  `CIRCULAR_REFERENCE`, `TYPE_MISMATCH`, `MISSING_IN_CONTEXT`...). The fast-check property tests
  check that resolving aliases is deterministic, that exactly every token of a cycle is rejected
  and that the CSS cascade gives each brand and theme its own values.
- The contract tests check that the generated files are up to date, that every semantic token has
  a value in every brand and theme, and that the text and background pairs meet WCAG 2.2 AA
  contrast in every combination.
- Deprecation: `color.select-ink` was renamed `color.on-select`. The old name stayed for a while as
  an alias with `$deprecated`. The type marks it `@deprecated`, `npm run tokens` warns about each
  use, `npm run tokens:codemod` rewrites them and a test fails if any is left in `apps/`. The
  alias was removed in chapter 16, when its migration metric counted no use.
- `@afa/ui` (`packages/ui`) has a headless `Popover` without a line of JavaScript: the HTML
  `popover` attribute opens, closes (with Escape or a click outside too) and manages focus, and
  the button that opens it is its implicit anchor, so CSS anchor positioning (`position-area`)
  places it. Where there is no anchor positioning, the browser centres it. The page's share button
  uses it.
- Base UI stays a comparison and not a dependency: its `Popover` positions with Floating UI in
  JavaScript, and here the browser does it. The opening is animated in CSS with
  `@starting-style`, because the open state belongs to the browser. React 19.3's
  `<ViewTransition>` and `addTransitionType` animate what React does control: the share result
  message, different on success and on failure.

To add or rename a token, or a brand or a theme, follow "Adding a token" in `AGENTS.md` or the
skill `.claude/skills/add-token/`.

## Chapter 6: the server-client boundary is a security boundary

A Server Action is a public endpoint: the client keeps only its ID, and anyone who can send the
same POST calls it, whatever the interface shows. The case study is React2Shell (CVE-2025-55182,
December 2025): an unauthenticated remote code execution in the deserialization of the RSC
protocol. The sources of every fact are in `docs/security-sources.md`. The repository does not
reproduce the vulnerability.

- `@afa/server-functions` (`packages/server-functions`), framework-free:
  `defineServerFunction({ name, input, policy, handler })`. On each call it reads the user through
  a port (`Session`), answers `UNAUTHENTICATED` without reading the input if the policy requires
  it, validates the input with Standard Schema (`INVALID_INPUT`), asks the policy (`FORBIDDEN`,
  `RATE_LIMITED`), runs the handler and checks that the answer is a `Result` of plain data. It
  never throws: an unexpected failure is `INTERNAL` with an `errorId`, and the real error goes to
  the server log with that id.
- The types reach the client: the handler receives the schema's output, and the caller sees the
  exact value and errors (`ResultOf`). Returning a function, a `Date` or a class instance is a type
  error, and an `INTERNAL` at run time too. There are no implicit public functions: the policy is
  required, and `anyone()` is the explicit way to say "public".
- `publishBlock` now goes through here: only the editor in Draft Mode can publish, and the preview
  bar shows one message per error code. `app/actions.ts` is the only `'use server'` module and
  each export only delegates to its server function.
- An LLM's output is untrusted input: `proposeBlock` receives a tool call and resolves it with
  `toolCallToBlock` and `resolveBlock`. The tests try invented tools, huge props, a `javascript:`
  link, props the schema does not declare and prompt injection instructions inside the text,
  which stay as escaped text.
- Contract tests: no module that reaches an island reads `process.env` except `NEXT_PUBLIC_*`, the
  list of `'use server'` modules and that of server functions with their policy are pinned, and no
  `'use server'` is allowed inside a function.
- What the design contains and what it does not: validation, authorization and plain answers
  protect the application's logic, but React2Shell was in the deserialization, before any
  application code runs. Against that, only updating `next`, which brings its own copy of the
  React server, helps.

To add a server function, follow "Adding a server function" in `AGENTS.md` or the skill
`.claude/skills/add-server-function/`.

## Chapter 7: hexagonal in the frontend, one domain and three runtimes

The product grid's cart stops being an island counter and becomes a domain with ports, which runs
the same on the Next.js server, in the browser and in an edge worker:

- `@afa/cart` (`packages/cart`) imports nothing and names no runtime global: no `process`, no
  `window`, no `fetch`, no `Date.now`. It has the domain (lines, limits, prices in whole cents), two
  ports (`CartRepository` and `PriceList`) and the use cases over them (`cartCommands` and
  `cartPricing`). Domain errors are values; a failing port rejects, and each runtime decides how to
  report it.
- Each runtime has a composition root that chooses its adapters. On the server, `quoteCart` (a
  public server function) prices a cart with the grid's catalog. In the browser, the cart lives in
  `localStorage` and reaches the island through context, via a port the island itself declares;
  the pages stay static. On the edge, `apps/cart-api` is a standard `fetch` over a key-value
  store, with a `tsconfig.json` without Node types.
- Each adapter passes its port's contract suite (`@afa/cart/testing`), and a test derives the list
  of adapters from the sources and fails if any does not run it.
- `@afa/cart-effect` writes the same use case with Effect 4 services and layers, for comparison:
  infrastructure errors move into the type, and the minimal bundle goes from about 2 KB to about
  41 KB (`npm run measure:cart`).

To add an adapter, follow "Adding a cart adapter" in `AGENTS.md` or the skill
`.claude/skills/add-cart-adapter/`.

## Chapter 8: monorepos with real boundaries

The boundaries between packages stop being a convention and become a contract that runs in
`npm test`:

- `tooling/architecture.ts` places each package in a layer (`core`, `view`, `comparison`, `app`)
  and says which layers each may import. `tooling/workspace.contract.test.ts` reads the whole
  workspace and fails if a module imports a package its `package.json` does not declare (a phantom
  dependency that only npm's hoisting resolves), if it imports another package by a path and not
  through its `exports`, if a manifest declares a workspace package nobody imports, if there is a
  cycle or if an import goes against the layers.
- `apps/web/src/route-budgets.contract.test.ts` bundles each route's client code with Rolldown
  (minified for production, without the framework) and compares it with a per-route byte budget.
  If it goes over, it names the heaviest modules. It also fails if an island imports a JSON data
  file or if the bundle names an absolute URL.
- `npm run measure:routes` prints each route's bytes.

The contract found two real phantom dependencies: the blocks exported by `@afa/registry` used zod,
declared only in `devDependencies`, and `tooling/` used `effect` without declaring it.

To add a package, follow "Adding a package" in `AGENTS.md` or the skill
`.claude/skills/add-package/`.

## Chapter 9: microfrontends with executable contracts

Another team contributes blocks to the registry without deploying the web app: a Module
Federation 2 remote that the page builder loads at run time, on the server.

- `apps/reviews-remote` is that team's application. Vite 8 and `@module-federation/vite` build it
  as a remote: it exposes `./blocks-v1` (the definitions of the `reviews-*` blocks and their views,
  Server Components) and shares React as a singleton. Its tests run the registry's block contract
  (`@afa/registry/testing`), the host's admission and a byte budget of its build.
- `@afa/federation` (`packages/federation`) reads the remote's `mf-manifest.json` as untrusted data
  and negotiates the shared modules before running a single line of the remote.
- `apps/web/src/remotes` loads the remote with the Module Federation runtime (Next.js 16 compiles
  with Turbopack, which has no Module Federation plugin), admits its blocks and their views, and
  federates the registry: a `reviews-*` type resolves with the remote. If the remote does not
  load, its blocks fall back to the audited fallback (`remote-unavailable`) and the page is
  published anyway.
- `npm run measure:remote` prints what the remote costs the host, sharing zod and not sharing it.

To add a block to a remote, or a new remote, follow "Adding a remote block" and "Adding a remote"
in `AGENTS.md` or the skill `.claude/skills/add-remote/`.

## Chapter 10: the URL as a public contract

The editor's view (which panel is open, which blocks are selected) lives in the URL, and a shared
link is treated as a public API:

- `@afa/url-state` (`packages/url-state`) defines typed, versioned queries: value types with no
  characters to escape, versions with typed migrations (`{ from, up }`, like the blocks') and a
  codec whose `decode` reads any query without throwing and whose `encode` writes the single
  canonical form.
- `@afa/url-state/testing` publishes `urlContract`: published versions do not change (an
  append-only snapshot), each pinned link keeps opening the same view, and three fast-check
  properties (round trip, links from earlier versions, any query).
- In the browser, the address bar is a port with two adapters: the Navigation API where it exists
  and the History API where it does not. The pages stay static.

To change the URL without breaking links, follow "Changing a URL" in `AGENTS.md` or the skill
`.claude/skills/change-url/`.

## Chapter 11: server state, optimistic UI and sync engines

The browser's cart stops living only in `localStorage` and syncs with a copy on the server:

- `@afa/sync` (`packages/sync`) is a framework-free core: a typed state machine as a table
  (`defineMachine`), a receiver that applies each mutation exactly once (`receive`,
  `createReceiver`) and a local-first engine (`createSyncEngine`): a queue of mutations with an
  idempotency key, one push in flight at a time, retries with backoff and an optimistic view that
  undoes itself when the server rejects a change.
- `syncCart` is the server function that receives the queue; `quoteCart` prices the checkout of
  `/cart`, which uses `useOptimistic` to show an estimate while the server answers.
- The tests run on a fake clock and a simulated network that partitions, loses answers and
  duplicates requests; a property test checks that two engines converge with the server without
  applying anything twice.
- `CART_TOOLS` exposes the cart to a model as tools: its edits enter the same queue.

To add a mutation kind, follow "Adding a cart mutation kind" in `AGENTS.md`.

## Chapter 12: generative UI, the registry as a safe catalog for agents

A model proposes blocks and the registry decides which ones reach a page:

- `packages/registry/src/generative.ts` admits a model's output as blocks: it copies it once as
  plain data, with limits on size, depth and number of values, before the schema reads it
  (`copyModelInput`, `admitToolCall`), and fills a page draft with a block limit (`createDraft`).
- `@afa/agent` (`packages/agent`) puts the model behind a port: the agent loop (`runAgent`),
  budgets for steps, tokens, cost and time (`createMeter`), versioned prompts with a fingerprint
  (`definePrompt`) and the eval metrics (`scoreEval`).
- `apps/web/src/ai` composes it: the provider module (`provider.ts`, with the AI SDK), the
  `compose-page` prompt as a published file and the generative UI evals, which in CI replay
  recorded runs with no network and no key (`npm run eval`) and, on demand, call the model
  (`npm run eval:live`, with `ANTHROPIC_API_KEY` in the environment).
- `apps/registry-mcp` serves the registry over MCP: the catalog as a resource, each block as a tool
  with its own schema and a preview as an MCP App. `.mcp.json` starts it.

To change a prompt or add an eval case, follow "Changing a prompt" and "Adding an eval case" in
`AGENTS.md`.

## Chapter 13: architecture and contract tests

The architecture tests that arrived chapter by chapter become a system:

- `tooling/guards.ts` lists each guard with its kind, the rule it protects, the `AGENTS.md` section
  that explains it and the test that proves it can fail; `guards.contract.test.ts` checks the
  list, the `Forgotten:` messages against the steps of `AGENTS.md` and that no guard skips a test.
- The nine cores and the edge worker declare their boundary as data and check it with a single
  contract (`tooling/core-boundary-contract.ts`), which walks each subfolder and reads the AST.
- The `*.planted.test.ts` files run the contract suites against implementations with a planted
  bug, and `tooling/planted.test.ts` pins which test fails with each one.
- The reviews remote keeps each consumer's pact (`apps/reviews-remote/consumers/`) and verifies it
  on every release.
- The per-route budgets have a ratchet, and `npm run mutation` runs Stryker over the guards' code.

## Chapter 14: performance and caching as architecture

The cache stops being a loose call to `cacheTag` and becomes a contract:

- `apps/web/src/cache/` declares the tag families (what each covers and who owns it), each
  `'use cache'` scope with its key and the families it carries, and each mutation that expires
  tags, how and from which module. `tagScope` and `expire` are the only door to `cacheTag`,
  `updateTag` and `revalidateTag`, and their types accept only what is declared.
- A contract test finds the scopes in the code, checks that no shared one has a visitor's data in
  its key or reaches it, and that every family has something that expires it.
- `POST /api/catalog-changed` expires `product:<sku>` in the background when the catalog changes.
- Each route exports `ensureStatic = 'navigation'`, and `npm run check:shell` measures, on the
  output of `next build`, the HTML, the JavaScript it loads (framework included), the CSS, the
  Suspense boundaries the HTML leaves waiting and each route's tags.

To add a cache scope, follow "Adding a cache scope" in `AGENTS.md`.

## Chapter 15: frontend observability

One trace per interaction, from the click to the cart's receiver:

- `@afa/telemetry` (`packages/telemetry`) is a framework-free core: a tracer with bounded buffers
  and sampling by trace id, the W3C `traceparent` read as untrusted input, an allowlist of
  attributes that is the redaction contract, an OTLP/JSON adapter and one span per model call,
  with tokens and cost.
- Adding to the cart is the `cart.add` interaction; the queue's push links to it and sends its
  `traceparent` to `syncCart`, whose server span continues the trace. Each server function answers
  inside its span; every fallback and every incident is recorded even when the trace is not
  sampled.
- The browser sends its spans with `sendBeacon` to `/api/telemetry`, which reads them again as
  untrusted input. The server exports them over OTLP/HTTP to `AFA_OTLP_TRACES_URL` or, without it,
  as one line per span.

To add a span, follow "Adding a span" in `AGENTS.md`.

## Chapter 16: evolution without a big bang, and leadership in the age of agents

The system changes without being rewritten, and decisions live where the code enforces them:

- Decisions as code: `docs/adr/` keeps the decision records, each with its owner and the guards
  that hold it up; each guard in `GUARDS` names the records it holds up, and
  `tooling/adr.contract.test.ts` requires the two lists to match.
- Expand and contract with a metric: a block's `component` was renamed `summary` in steps
  (expand, count, migrate with a codemod, contract). `tooling/fitness.ts` counts what is left of
  the old path and `tooling/ratchet.json` only lets it go down. `npm run fitness` lists it;
  `npm run codemod -- block-summary` migrates what it can prove. A remote that still sends
  `component` shows up in the log as `[remote-deprecated]`.
- Budgets with history: each change to a route's budget is a line of
  `apps/web/src/route-budgets.ledger.ts`, with the measurement, the owner and the reason; a drift
  of more than 10 % over the last accepted decision requires a record of its own (ADR-0006).
- Review: `npm run review -- origin/main` orders a change the way it is best read (decisions,
  guards, code) and `.github/CODEOWNERS` gives the owner the review of every file that is a
  decision.

To change a published API, follow "Evolving an API" in `AGENTS.md`; to record a decision or move
a budget, "Recording a decision" and "Changing a route budget".

## Contract tests

Some steps are kept by hand, such as registering a new block. Each one has a test that fails with
a `Forgotten:` message naming the forgotten step. The steps are in `AGENTS.md`.

## Agent configuration

`AGENTS.md` is the single source of instructions for coding agents. `CLAUDE.md`,
`.github/copilot-instructions.md` and `.cursor/rules/agents.mdc` only point to that file. The
skills `.claude/skills/add-block/`, `.claude/skills/add-plugin/`, `.claude/skills/add-token/`,
`.claude/skills/add-server-function/`, `.claude/skills/add-cart-adapter/`,
`.claude/skills/add-package/`, `.claude/skills/add-remote/`, `.claude/skills/change-url/`,
`.claude/skills/change-prompt/`, `.claude/skills/add-guard/`, `.claude/skills/add-cache-scope/`,
`.claude/skills/add-span/`, `.claude/skills/evolve-api/` and `.claude/skills/record-decision/`
describe the path to add a block, a plugin, a token, a server function, a cart adapter, a package,
a remote block, a guard, a cache scope and a span, to change a URL, a prompt or a published API,
and to record a decision. `.mcp.json` starts the registry's MCP server for the agents that work in
the repository. Chapter 16 of the book explains why it is organized this way.

## The articles site

`site/` holds articles based on the book, published to GitHub Pages by
`.github/workflows/pages.yml` (Jekyll). It is not part of the app, its build or `npm run verify`.

## License

The code is published under the MIT license (see `LICENSE`). The book's text is not part of this
repository: its content is all rights reserved.
