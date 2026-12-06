---
title: "Module Federation with Next.js 16 App Router: What Actually Works"
description: "Module Federation with Next.js 16 and the App Router: why nextjs-mf is out, how to load remotes with the runtime alone, and the contracts that keep it safe."
tags: [nextjs, react, microfrontends, architecture]
chapter: 9
---

*By the author of Advanced Frontend Architecture*

If you search for "Module Federation with Next.js", most of what you find assumes a webpack plugin and the Pages Router. That combination is not where a new Next.js 16 project lives. This article explains what still works with the App Router, as of December 2026, and shows a setup that runs in a real repository: a Next.js host that loads another team's React Server Components at runtime, checks them before running them, and degrades to a named fallback when the other team's deployment is missing or broken.

Every excerpt below is copied from the book's public companion repository, linked at the end.

## Why the classic plugin is out

For years the answer was `@module-federation/nextjs-mf`, a webpack plugin. Two separate facts rule it out for an App Router project today.

First, Next.js 16 uses Turbopack as its default bundler, for production builds too, and its docs say plainly: "Turbopack does not support webpack plugins." Second, the plugin's README now starts by saying "Next.js Support is in maintenance mode"; the GitHub issue it points to (#3153, November 2024) adds: "App router is entirely unsupported."

You can force webpack back with `next build --webpack` and stay on the Pages Router. That trades your framework's direction for one tool. If your pages are built on Server Components, it is the wrong trade.

## What does work: the runtime without a host plugin

Module Federation 2 split the runtime out of the bundler. The package `@module-federation/runtime` exposes `createInstance` and `loadRemote`, and it does not care which bundler built the host. Version 2 also makes each remote publish an `mf-manifest.json` that lists its entry file, its exposed modules and the dependencies it wants to share, with version ranges.

That gives a workable split:

- The **host** (Next.js 16, Turbopack, App Router) uses no federation plugin at all. It uses only the runtime.
- The **remote** is built by any bundler that has a Module Federation 2 plugin. In the repository it is Vite 8 with `@module-federation/vite`.
- The remote's code is loaded **on the server**, inside the Next.js process, so its blocks render as Server Components and the browser receives plain HTML.

The cost of skipping the host plugin is that nothing happens at build time. No generated types, no compile-time resolution of `reviews/blocks-v1`, no shared-module config in a bundler file. Everything the plugin used to do, the host now does at runtime. That sounds worse until you notice the upside: runtime code can be tested, and it can refuse.

## The remote: a versioned contract in the expose name

Here is the remote's build. From `apps/reviews-remote/vite.config.ts`:

```ts
export default defineConfig({
  // The production JSX runtime, whatever NODE_ENV says: a build under a test runner must share
  // the same modules as the one CI deploys (`react/jsx-runtime`, never `jsx-dev-runtime`).
  oxc: { jsx: { runtime: 'automatic', development: false } },
  build: {
    target: 'es2024',
    // An ES module per chunk and no HTML page: the host imports the entry, nothing else runs.
    rolldownOptions: { input: {} },
  },
  plugins: [
    federation({
      name: 'reviews',
      filename: 'remoteEntry.js',
      manifest: true,
      dts: false,
      exposes: { './blocks-v1': './src/blocks-v1.ts' },
      shared: {
        react: { singleton: true, requiredVersion: '^19.3.0' },
        'react/jsx-runtime': { singleton: true, requiredVersion: '^19.3.0' },
        zod: { singleton: false, requiredVersion: '^4.6.0' },
      },
    }),
  ],
});
```

Three choices matter.

The version lives in the name `./blocks-v1`. The host asks for that exact expose, and the manifest says whether it exists before any code runs. A breaking change becomes `./blocks-v2`, published next to v1 until the host moves over. You never edit v1 in place.

React and its JSX runtime are singletons. The remote's views create elements that the host's React renders, so there must be exactly one React in the process. Zod is shared, but not as a singleton: when the host's zod fits the range, the remote borrows it; otherwise the remote loads the copy it ships.

The `oxc` line pins the production JSX runtime. It exists because of a bug found in testing, covered below.

The exposed module itself is small. From `apps/reviews-remote/src/blocks-v1.ts`:

```ts
export const blocks = [reviewsSummary] as const;

/** One Server Component per block type. The host renders it with the props the block resolved. */
export const views: Readonly<Record<string, (input: { props: never }) => ReactNode>> = {
  'reviews-summary': ReviewsSummaryView,
};
```

A list of block definitions (each with a type, version and schema) and one Server Component per type. The type `reviews-summary` carries a prefix on purpose: the reviews remote owns every `reviews-*` type and nothing else. A namespace per remote means no name coordination between teams, and a stored block tells you which team serves it.

## The host reads the manifest before it runs anything

The manifest is JSON written by another deployment. Treat it like any untrusted input. The repository's `readManifest` copies only the fields the host needs and rejects shapes it does not understand. Its file rules force every path to stay inside the folder the host chose for that remote: no `..`, no URL scheme, no query string. It also ignores the `publicPath` the plugin writes.

Be honest about the limit of that rule. It constrains what the manifest declares. Once `remoteEntry.js` runs, it can `import()` whatever it wants. The real protection is which remotes the host agrees to load at all, which we will get to.

## Shared-singleton negotiation that fails closed

With a valid manifest, the host checks whether loading is possible at all, by comparing what the remote wants to share against what the host offers. From `packages/federation/src/negotiate.ts`:

```ts
  for (const { name, singleton, requiredVersion } of manifest.shared) {
    // Own keys only: `constructor` or `toString` are not modules the host provides.
    const provided = Object.hasOwn(host, name) ? host[name] : undefined;
    const mustBeSingleton = contract.singletons.includes(name);
    if (mustBeSingleton && !singleton) {
      issues.push({
        code: 'NOT_SINGLETON',
        name,
        detail: `the remote shares ${name} as a copy of its own: there is one ${name} per process`,
      });
      continue;
    }
// ...
    const inRange = satisfies(provided.version, requiredVersion);
    if (inRange === null) {
      issues.push({
        code: 'UNSUPPORTED_RANGE',
        name,
        detail: `the host reads ^, ~ and exact ranges; ${name} asks for ${requiredVersion}`,
      });
    } else if (inRange) {
      fromHost.push(name);
    } else if (singleton) {
      issues.push({
        code: 'VERSION_MISMATCH',
        name,
        detail: `the remote needs ${name} ${requiredVersion}; the host provides ${provided.version}`,
      });
    } else {
      ownCopies.push(name);
    }
  }
```

The output is either an agreement (which modules come from the host, which the remote brings itself) or the full list of issues at once, so the other team can fix them in one release. There are seven issue codes in total, including a missing expose and an entry that is not an ES module.

The range parser only understands exact versions, `^` and `~`. Anything else, such as `>=19`, counts as disagreement. That keeps the package dependency-free and turns an unusual range into a conversation instead of a guess.

Why negotiate at all, when the Module Federation runtime already does? Because of what the runtime does when its own check fails. The repository pins it with a characterization test: a host provides `react/jsx-runtime` 18.3.1 while the remote requires `^19.3.0`. With runtime 2.9.4, the runtime logs a warning ("Version 18.3.1 from lenient-host of shared singleton module react/jsx-runtime does not satisfy the requirement of reviews which needs ^19.3.0") and then hands over the host's copy anyway.

For a general-purpose runtime that is a fair default. On a server, nobody reads that warning until an incident. The host's own negotiation turns that case into `VERSION_MISMATCH`, and the remote never runs. The characterization test exists because this is third-party behavior, not a documented promise. If a future runtime version changes it, the test will tell you.

## Loading with the runtime, and nothing else

Only after agreement does the runtime enter. From `apps/web/src/remotes/load-remote.ts`:

```ts
    const { entry, expose, fromHost } = agreed.value;
    const federation = createInstance({
      name: 'web',
      remotes: [{ name, entry: pathToFileURL(join(dir, entry)).href, type: 'module' }],
      // Only what was agreed: a module the host did not agree to share is the remote's own copy.
      shared: Object.fromEntries(
        fromHost.map((module) => {
          const { version, lib } = host.shared[module] ?? { version: '0.0.0', lib: () => null };
          const singleton = host.contract.singletons.includes(module);
          return [module, { version, lib, shareConfig: { singleton, requiredVersion: false } }];
        }),
      ),
```

The runtime only sees the modules the host agreed to share, so it cannot step outside the negotiation. The entry itself is imported natively, with two magic comments so Turbopack does not try to resolve a file that does not exist at build time. From the same file:

```ts
const importEntry = (url: string): Promise<unknown> =>
  import(/* webpackIgnore: true */ /* turbopackIgnore: true */ url);
```

The Turbopack docs list both comments as honored. Note the `file:` URL. Node cannot import code from an HTTP address, so here a remote release is a folder on disk. Loading over the network would need a fetch, a per-version digest check and then the import. The repository does not do that yet.

`loadRemote` never throws. A missing folder, broken JSON, a failed negotiation, an entry that throws, or a load that exceeds the timeout (five seconds in the repository) all return `{ status: 'unavailable', detail }`. The detail is for logs and never includes the remote's error message, because a message thrown by another team's code can contain a token or an internal hostname. Only the error's kind is logged.

## Admitting remote blocks: the whole module or nothing

Loading a module does not mean accepting it. `admitRemoteBlocks`, in the registry package, runs the remote's exports through the same rules a local block meets, plus three of its own: the type must be inside the remote's namespace, the block must have a description, and it must not declare a data loader. From `packages/registry/src/federation.ts`:

```ts
  if (typeof type !== 'string' || !type.startsWith(namespaceOf(remote))) {
    throw new Refused(
      `${where} has type ${JSON.stringify(type)}, outside its namespace ${remote}-*`,
    );
  }
  const standard = schemaOf(schema);
  if (standard === null) throw new Refused(`"${type}" has no Standard Schema (v1)`);
  if (typeof description !== 'string' || description.trim() === '') {
    throw new Refused(`"${type}" has no description: the model reads it as the tool description`);
  }
  if (load !== undefined || cache !== undefined) {
    throw new Refused(`"${type}" declares a loader: a remote block renders from its props only`);
  }
```

The host reads each field once and keeps its own copy, including a frozen wrapper around the schema's `validate`. Without that, a remote could swap its validator after admission, and an adversarial review of the repository found exactly that bug before it was fixed.

The no-loader rule is a scope decision for v1: a remote block renders from its props, and it gets no access to the host's catalog or cache. A block that needs data means a `./blocks-v2` and a design discussion.

The key trick is that the remote's CI runs this same function. From `apps/reviews-remote/src/remote.contract.test.ts`:

```ts
describe('the ./blocks-v1 module of the reviews remote', () => {
  it('passes the host admission: its namespace, a description, no loader, no type twice', () => {
    const admitted = admitRemoteBlocks('reviews', exposed, []);
    expect(admitted.ok ? [] : admitted.error).toEqual([]);
  });
```

The other team does not guess what the host will accept. They import the host's admission and run it before publishing. A block with a loader fails in their pipeline with the message the host would have logged.

Two more contracts close the loop. A build test in the remote builds it the way CI deploys it, reads the manifest with the host's reader, negotiates, and checks that no loaded file contains `react.transitional.element`, the marker React 19 puts on its elements. A file containing it means React was bundled instead of shared. That test exists because the first real build did ship a 20,872 B React chunk: under Vitest, `NODE_ENV` was not `production` and the output changed. The lesson generalizes. The build you test has to be the build you deploy, and you should assert on the output, not the config. On the host side, a consumer test builds the remote and resolves every block the host has actually stored in the `reviews-*` namespace.

## Failing with a name

The host routes each block by its type prefix. A `reviews-*` type goes to the remote's registry; anything else goes to the local one. If the remote did not load, those blocks resolve to a fallback with the reason `remote-unavailable` and the detail of why. The view is called inside a `try`, so a view that throws while rendering also becomes a fallback instead of a broken page. With the remote's folder missing, the repository's `next build` still succeeds and logs:

```text
[remote-unavailable] reviews its mf-manifest.json cannot be read (ENOENT)
```

Two remotes claiming overlapping namespaces throw `NAMESPACE_TAKEN` when the composition module loads, which means `next build` fails instead of a page failing later.

## What it costs

In the chapter's measurement (Vite 8.4.0, `@module-federation/vite` 1.25.2), the host loads 103,765 B minified (33,292 B gzip) from the remote when it shares zod, and 497,142 B when it does not, because the remote then loads its own 393 kB zod copy. Most of the shared-case total is Module Federation's own runtime and container, about 87 kB, which is a fixed cost per remote. Because the remote renders on the server, the route's client bundle did not change by a byte.

## When microfrontends are the wrong tool

- **A single team, or several that release together.** If the pain is people stepping on each other's code, a monorepo with enforced package boundaries fixes it without a runtime seam.
- **Teams that own whole pages.** Serve separate routes from separate apps behind one domain. No module federation needed.
- **Code you do not control.** A server-loaded remote runs with your server's privileges: environment variables, network, secrets. Admission checks shape, not intent. For a third-party widget, an iframe on its own origin isolates far better.
- **A remote that needs the host's state.** If the block needs the session, cart or cache, the seam cuts through your domain, not your presentation.

Know the production failure modes too. A remote deploys and does not appear, because the page is cached and the process still holds the old module. A release that overwrites the old folder leaves two host processes on two versions. A slow remote at build time bakes a fallback into a static page. Write each release to a new folder, keep the remote list in reviewed code (never CMS config), and plan cache invalidation per remote.

## Going further

Chapter 9 of *Advanced Frontend Architecture* goes deeper than this article: the full manifest reader and its path rules, the reusable block-contract suite, the runtime characterization tests, the cache tagging per remote, every bug the adversarial review found, and the list of what is still planned. All the code is in the public repository at [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada). The book is on [Leanpub](https://leanpub.com/advanced-frontend-architecture), where chapter 2 is a free sample, and on [Hotmart](https://go.hotmart.com/R108820564W).
