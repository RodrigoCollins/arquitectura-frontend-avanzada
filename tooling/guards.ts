/**
 * Every guard of the repository, with what it protects. `guards.contract.test.ts` fails on a
 * guard file missing here, a section AGENTS.md does not have, or a proof that does not exist.
 *
 * A guard is a test whose subject is the code base, not a function: it holds a rule that no type
 * expresses. Its kind says what it can see:
 *
 * - `boundary`: what a module may import or name. Sees the source; never sees what runs.
 * - `graph`: the edges between packages, routes or bundles. Sees declared structure; never why.
 * - `registration`: what exists is wired and listed, the "Forgotten: step N" checks. Sees
 *   presence; never quality.
 * - `budget`: a number under a ceiling, a fitness function. Sees the trend; never the reason.
 * - `snapshot`: a public contract that is appended to, never edited. Sees change; not intent.
 * - `suite`: a contract a provider runs on its own implementation. Sees one implementation at a
 *   time, in sequence; never concurrency.
 * - `consumer`: what a consumer stores or calls, checked against the provider. Sees the uses
 *   that are recorded; never the ones that are not.
 * - `characterization`: the behaviour of code the repository does not own, pinned.
 * - `meta`: guards about guards.
 *
 * `proof` is the test that plants a violation and shows the guard fails on it, or null where no
 * test does yet: a guard with no proof is one nobody has seen fail.
 */
export type GuardKind =
  | 'boundary'
  | 'graph'
  | 'registration'
  | 'budget'
  | 'snapshot'
  | 'suite'
  | 'consumer'
  | 'characterization'
  | 'meta';

export interface Guard {
  readonly kind: GuardKind;
  /** The rule it holds, in one line. */
  readonly protects: string;
  /** The `## ` section of AGENTS.md that states the rule. */
  readonly section: string;
  readonly proof: string | null;
  /**
   * The decision records it holds (`docs/adr/`), each of which names it back
   * (`adr.contract.test.ts`). Absent for a guard older than its record: `guards-without-adr` in
   * `tooling/fitness.ts` counts them, and the count only goes down.
   */
  readonly adrs?: readonly string[];
}

const CORE = 'tooling/core-boundary.test.ts';

const boundary = (protects: string): Guard => ({
  kind: 'boundary',
  protects,
  section: 'Core boundaries',
  proof: CORE,
});

export const GUARDS: Readonly<Record<string, Guard>> = {
  // Boundaries: what a module may import or name.
  'packages/registry/src/boundaries.contract.test.ts': boundary(
    'the registry core imports only Standard Schema types and names no runtime global',
  ),
  'packages/plugins/src/boundaries.contract.test.ts': boundary(
    'the plugin core imports nothing and names no runtime global',
  ),
  'packages/server-functions/src/boundaries.contract.test.ts': boundary(
    'the server function core imports only Standard Schema types',
  ),
  'packages/tokens/src/boundaries.contract.test.ts': boundary(
    'the token compiler is pure: only build.ts and cli.ts touch the disk',
  ),
  'packages/ui/src/boundaries.contract.test.ts': boundary(
    'the components import only react and ship no client island',
  ),
  'packages/cart/src/boundaries.contract.test.ts': boundary(
    'the cart core imports nothing and names no runtime global',
  ),
  'packages/federation/src/boundaries.contract.test.ts': boundary(
    'the federation core imports nothing and names no runtime global',
  ),
  'packages/url-state/src/boundaries.contract.test.ts': boundary(
    'the URL codec imports nothing and reads no address bar',
  ),
  'packages/sync/src/boundaries.contract.test.ts': boundary(
    'the sync core imports nothing and names no runtime global',
  ),
  'packages/agent/src/boundaries.contract.test.ts': boundary(
    'the agent core imports nothing, not even a provider SDK, and names no runtime global',
  ),
  'packages/telemetry/src/boundaries.contract.test.ts': boundary(
    'the telemetry core imports nothing and names no runtime global: time, ids and export are ports',
  ),
  'apps/cart-api/src/boundaries.contract.test.ts': boundary(
    'the edge worker imports only the cart domain',
  ),
  'tooling/core-boundary-contract.ts': {
    kind: 'suite',
    protects: 'one walk, one parser and one message for every core boundary',
    section: 'Core boundaries',
    proof: 'tooling/planted.test.ts',
  },
  'apps/web/src/client-boundary.contract.test.ts': {
    kind: 'boundary',
    protects: 'no client island reaches server-only code or a secret',
    section: 'Client islands',
    proof: 'tooling/client-boundary.test.ts',
  },
  'apps/web/src/cache/cache.contract.test.ts': {
    kind: 'boundary',
    protects:
      'every cache scope is declared with its key, a shared one reaches no visitor, and only next-cache.ts tags or expires',
    section: 'Cache tags',
    proof: 'tooling/cache-scopes.test.ts',
  },
  'apps/web/src/styles/tokens.contract.test.ts': {
    kind: 'boundary',
    protects: 'the app chooses no colour itself and reads only tokens that exist',
    section: 'Design tokens',
    proof: 'tooling/css.test.ts',
  },
  'apps/web/src/styles/popover.contract.test.ts': {
    kind: 'boundary',
    protects: 'a popover stays hidden where the Popover API is missing',
    section: 'Components (`@afa/ui`)',
    proof: 'tooling/css.test.ts',
  },

  // Graphs: the edges between packages and routes.
  'tooling/workspace.contract.test.ts': {
    kind: 'graph',
    protects: 'declared dependencies, exports only, no cycles, the layers of architecture.ts',
    section: 'Workspace boundaries',
    proof: 'tooling/workspace-planted.test.ts',
    adrs: ['ADR-0002'],
  },
  'apps/web/src/cache/invalidations.test.ts': {
    kind: 'graph',
    protects:
      'every tag family a cache scope carries is expired by a declared mutation, or says why not',
    section: 'Cache tags',
    proof: 'apps/web/src/cache/invalidations.test.ts',
  },
  'apps/web/src/plugins/bundle.contract.test.ts': {
    kind: 'graph',
    protects: 'a route reaches exactly the plugins its host enables',
    section: 'Plugins',
    proof: 'tooling/route-graph.test.ts',
  },

  // Registration: what exists is wired and listed.
  'packages/registry/src/blocks/blocks.contract.test.ts': {
    kind: 'registration',
    protects: 'every block has its folder, test, description, registry entry and valid props',
    section: 'Adding a block',
    proof: null,
  },
  'apps/registry-mcp/src/mcp-json.contract.test.ts': {
    kind: 'registration',
    protects: '.mcp.json starts the registry server from a file that exists, with no secret',
    section: 'MCP',
    proof: null,
  },
  'packages/blocks-react/src/views.test.tsx': {
    kind: 'registration',
    protects: 'every registered block has a view in exampleViews',
    section: 'Adding a block',
    proof: null,
  },
  'apps/web/src/plugins/plugins.contract.test.ts': {
    kind: 'registration',
    protects: 'every plugin has its folder, its test and a catalog entry',
    section: 'Adding a plugin',
    proof: null,
  },
  'apps/web/src/server-functions/server-functions.contract.test.ts': {
    kind: 'registration',
    protects: 'every Server Action only delegates to a listed server function with its policy',
    section: 'Server functions',
    proof: 'tooling/server-boundary.test.ts',
  },
  'packages/cart/src/adapters.contract.test.ts': {
    kind: 'registration',
    protects: 'every cart adapter runs the contract suite of its port',
    section: 'Adding a cart adapter',
    proof: null,
  },
  'apps/reviews-remote/src/remote.contract.test.ts': {
    kind: 'registration',
    protects: 'the remote passes the host admission and runs the block contract on each block',
    section: 'Adding a remote block',
    proof: 'tooling/planted.test.ts',
  },

  // Budgets: fitness functions with a ceiling.
  'apps/web/src/telemetry/telemetry.contract.test.ts': {
    kind: 'registration',
    protects:
      'every server function answers inside its span, the browser trace continues on the server, every fallback is recorded, and nothing outside ATTRIBUTES or from the request is exported',
    section: 'Observability',
    // Seen failing by hand (serve without tracedCall); no planted test yet.
    proof: null,
  },
  'apps/web/src/telemetry/telemetry-budget.contract.test.ts': {
    kind: 'budget',
    protects:
      'the browser samples at most one visit in ten, the server at least as often, and the largest span fits one beacon',
    section: 'Observability',
    proof: null,
  },
  'apps/web/src/route-budgets.contract.test.ts': {
    kind: 'budget',
    protects: 'each route ships at most its budget of client code, no data file, no origin',
    section: 'Client budgets',
    proof: 'tooling/route-bundle.test.ts',
    adrs: ['ADR-0003', 'ADR-0006'],
  },
  'apps/reviews-remote/src/build.contract.test.ts': {
    kind: 'budget',
    protects: 'the built remote negotiates with its host, carries no React and fits its bytes',
    section: 'Remotes (Module Federation 2)',
    proof: 'packages/federation/src/negotiate.test.ts',
  },
  'apps/web/src/performance/performance.contract.test.ts': {
    kind: 'budget',
    protects:
      'every route is static by declaration (ensureStatic) and no block life leaves the App Shell',
    section: 'Performance budgets',
    proof: 'tooling/segment-config.test.ts',
  },
  'apps/web/src/page-builder/cache-tags.contract.test.ts': {
    kind: 'budget',
    protects: 'the content fits the cache tag limits of Next.js',
    section: 'Cache tags',
    proof: null,
  },

  // Snapshots: public contracts, appended to.
  'apps/web/src/workspace-view/workspace-url.contract.test.ts': {
    kind: 'snapshot',
    protects: 'a released URL version is frozen and a pinned link keeps its meaning',
    section: 'Changing a URL',
    proof: 'packages/url-state/src/testing/released.test.ts',
  },
  'apps/web/src/ai/prompts.contract.test.ts': {
    kind: 'snapshot',
    protects: 'a released prompt file is never edited: each one is pinned by its fingerprint',
    section: 'Changing a prompt',
    proof: null,
  },
  'packages/tokens/src/tokens.contract.test.ts': {
    kind: 'snapshot',
    protects: 'the generated tokens are what the sources compile to, without issues',
    section: 'Adding a token',
    proof: null,
  },

  // Suites: a contract each provider runs on its own implementation.
  'packages/cart/src/testing/cart-repository.contract.ts': {
    kind: 'suite',
    protects: 'what every CartRepository adapter does, whatever it stores in',
    section: 'Adding a cart adapter',
    proof: 'tooling/planted.test.ts',
  },
  'packages/cart/src/testing/price-list.contract.ts': {
    kind: 'suite',
    protects: 'what every PriceList adapter answers',
    section: 'Adding a cart adapter',
    proof: null,
  },
  'packages/registry/src/testing/block-contract.ts': {
    kind: 'suite',
    protects: 'the rules every block meets, local or remote',
    section: 'Adding a block',
    proof: 'tooling/planted.test.ts',
  },
  'packages/url-state/src/testing/url-contract.ts': {
    kind: 'suite',
    protects: 'a public URL keeps its released versions, its keys and its pinned links',
    section: 'The URL as a contract',
    proof: 'packages/url-state/src/testing/released.test.ts',
  },

  // Consumers: what a consumer uses, checked against the provider.
  'apps/web/src/remotes/remote-content.contract.test.ts': {
    kind: 'consumer',
    protects:
      'the content stored in a remote namespace resolves with the remote as built, and its pact says so',
    section: 'Consumer pacts',
    proof: 'apps/web/src/remotes/__testing__/pact.test.ts',
  },
  'apps/reviews-remote/src/consumers.contract.test.ts': {
    kind: 'consumer',
    protects: 'each release of the remote reads every block its consumers store',
    section: 'Consumer pacts',
    proof: 'packages/registry/src/testing/consumer-pact.test.ts',
  },
  'packages/registry/src/testing/consumer-pact.contract.ts': {
    kind: 'suite',
    protects:
      'what a provider checks of a consumer pact: each stored block resolves and has a view',
    section: 'Consumer pacts',
    proof: 'packages/registry/src/testing/consumer-pact.test.ts',
  },

  // Characterization: behaviour the repository does not own.
  'apps/web/src/remotes/mf-runtime.characterization.test.ts': {
    kind: 'characterization',
    protects: 'what the Module Federation runtime does with a singleton out of range',
    section: 'Remotes (Module Federation 2)',
    proof: null,
  },

  // Guards about guards.
  'tooling/guards.contract.test.ts': {
    kind: 'meta',
    protects: 'every guard is listed, documented and proven, and no guard is skipped',
    section: 'Architecture tests',
    proof: 'tooling/guard-inventory.test.ts',
  },

  // Fitness of a migration: what is left of an old path, a count that only goes down.
  'tooling/fitness.contract.test.ts': {
    kind: 'budget',
    protects: 'each count of an old path in tooling/ratchet.json goes down, never up',
    section: 'Evolving an API',
    proof: 'tooling/ratchet.test.ts',
    adrs: ['ADR-0004', 'ADR-0005'],
  },
  'tooling/adr.contract.test.ts': {
    kind: 'meta',
    protects: 'each decision record names the guards that hold it, and each of them links it back',
    section: 'Decision records',
    proof: 'tooling/adr.test.ts',
    adrs: ['ADR-0001'],
  },
  'tooling/review-map.contract.test.ts': {
    kind: 'registration',
    protects: 'every file that is a decision has the owner as its reviewer in CODEOWNERS',
    section: 'Reviewing a change',
    proof: 'tooling/review-map.test.ts',
    adrs: ['ADR-0007'],
  },
};
