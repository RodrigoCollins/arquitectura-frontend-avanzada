---
title: "Enforcing package boundaries in a TypeScript monorepo"
description: "A monorepo where any package can import any file isn't modular. Turn the package graph into data and test it: declared deps, exports, layers, budgets."
tags: [typescript, monorepo, architecture, testing]
chapter: 8
---

*By the author of Advanced Frontend Architecture*

Put ten packages in one repository and you get two dependency graphs. The first lives in the manifests: every `package.json` lists what its package depends on. The second lives in the code: every `import` statement says what one file actually uses. Your package manager, your CI cache and every new hire read the first graph. Node and the bundler run the second. Nothing in a standard setup checks that they agree.

This article shows a small, testable way to make them agree. The idea is simple: load the whole workspace into memory as plain data, then write each architecture rule as a pure function over that data. The rules end up as ordinary unit tests that run in well under a second. The code comes from the public companion repository of the book, an npm workspaces monorepo with Next.js, React and several framework-free packages.

## Three ways a monorepo lies to you

**Phantom dependencies.** npm and classic Yarn install everything into one flat `node_modules` at the root. Node's resolver walks up the folder tree until it finds a match. So a package can import `zod` without declaring it, as long as some sibling declares it. Builds pass and tests pass. Then the sibling drops `zod`, and a package nobody touched breaks.

This is not hypothetical. The first run of the workspace contract in the companion repo found that the registry package's example blocks called `zod` at run time while the manifest listed it only under `devDependencies`. It had been like that for six chapters' worth of reviews. Hoisting hid it.

**Relative imports that skip `exports`.** The `exports` field in `package.json` is a package's public surface. With it in place, Node refuses any subpath that isn't listed and throws `ERR_PACKAGE_PATH_NOT_EXPORTED`. But that guard only works for imports by package name. A path like `../../../../packages/cart/src/service` never touches a manifest. It's just a file on disk, and the bundler happily includes it. In a monorepo every private module of every package is a few `../` away, and editor autocomplete will sometimes offer that path first.

**One import that changes what a page weighs.** Someone imports a heavy library into a browser entry point because it's already in the repo. Every route that loads that island now downloads tens of kilobytes more. Nothing fails. A dashboard shows it weeks later, when nobody remembers which commit did it.

All three are the same kind of problem: a rule exists in someone's head or in a diagram, and nothing runs it.

## Step one: the workspace as data

Separate loading from checking. A loader reads the root manifest's `workspaces` globs, opens each package's `package.json`, and collects its TypeScript files. Everything downstream receives this structure and nothing else. From `tooling/workspace-graph.ts`:

```ts
export interface WorkspacePackage {
  readonly name: string;
  /** Relative to the repository root, with `/`; `''` for the root. */
  readonly dir: string;
  /** `dependencies` and `peerDependencies`: what a module may import at run time. */
  readonly dependencies: readonly string[];
  readonly devDependencies: readonly string[];
  /** The `exports` map: the only subpaths another package may import. */
  readonly exports: Readonly<Record<string, string>>;
  readonly files: readonly SourceFile[];
}

export interface Workspace {
  /** The repository root: its modules are the tooling, its devDependencies the shared tools. */
  readonly root: WorkspacePackage;
  readonly packages: readonly WorkspacePackage[];
}
```

The payoff is cheap tests. A rule's test builds a fake workspace of two packages, each with one file written as a string, and asserts the exact finding. No disk involved. The contract against the real repo is then a handful of `expect(findings).toEqual([])` lines.

One detail matters more than it looks: normalize `exports` when you load it. A manifest can write it as a single string, as an object of conditions like `{ import, types }`, or as a map of subpaths. A loader that only understands the third form will report false violations the first time someone writes `"exports": "./src/index.ts"`.

## Read imports with a parser, not a regex

The first version of the import reader in the repo used two regular expressions. It worked until the workspace check read a JSDoc comment that mentioned `import('x')` and reported a phantom dependency on a package called `x`. The quick fix, stripping comments with another regex, was worse: a string like `'src/*'` opened a fake comment that swallowed every import until the next real `*/`. A boundary check that silently stops seeing imports fails open. It goes green with the violation inside.

The fix was to stop reading text. The repo already had Rolldown as a dev dependency, and Rolldown exposes its Oxc parser as `parseAst`. Walking the syntax tree gives you exact answers: comments and strings aren't imports, `import('./cart').Cart` in a type position is type-only, and a file that doesn't parse throws with its name instead of quietly returning an empty list.

## Rule: import only what you declare

With the data in place, the first rule compares every bare import against its own package's manifest. From `tooling/workspace-graph.ts`:

```ts
export function undeclaredImports(workspace: Workspace): string[] {
  const workspaceNames = new Set(workspace.packages.map(({ name }) => name));
  const tools = new Set(workspace.root.devDependencies);
  const findings: string[] = [];
  for (const pkg of [...workspace.packages, workspace.root]) {
    const isRoot = pkg === workspace.root;
    const runtime = new Set(pkg.dependencies);
    const dev = new Set(pkg.devDependencies);
    for (const { file, specifier } of importsIn(pkg)) {
      if (!isBare(specifier) || isBuiltin(specifier)) continue;
      const name = packageNameOf(specifier);
      if (name === pkg.name || runtime.has(name)) continue;
      if (isRoot && workspaceNames.has(name)) continue;
      if ((isRoot || isTestFile(file)) && (dev.has(name) || tools.has(name))) continue;
      if (isBuildConfig(pkg, file) && dev.has(name)) continue;
      findings.push(
        dev.has(name)
          ? `${file} imports ${name}, which ${pkg.name} declares only in devDependencies`
          : `${file} imports ${name}, which ${pkg.name} does not declare`,
      );
    }
  }
  return findings;
}
```

A few choices are worth calling out. Shipping code may use `dependencies` and `peerDependencies`. Tests may also use their package's `devDependencies` plus the root's, because the repo installs Vitest once at the top. That's a convention, and now it's written down as code. The two error messages differ on purpose: "declares only in devDependencies" means move a line, while "does not declare" means add one. And type-only imports count. An `import type` from a package you don't declare compiles inside the workspace and fails for anyone consuming the package outside it.

## Rule: enter another package only through its exports

The second rule closes the relative-path hole. For bare imports it checks the subpath against the target's normalized `exports` map. For relative imports it resolves the path and checks that it stays inside the importing package. Here is the relative half, from `tooling/workspace-graph.ts`:

```ts
      const resolved = posix.join(posix.dirname(file), specifier);
      const outside =
        pkg === workspace.root
          ? packageDirs.some((dir) => insideOf(dir, resolved))
          : !insideOf(pkg.dir, resolved) && !(isTestFile(file) && resolved.startsWith('tooling/'));
      if (outside) {
        findings.push(
          `${file} imports ${specifier}, which resolves outside ${pkg.name} (${resolved}): import it through the exports of its package`,
        );
      } else if (pkg !== workspace.root && !isTestFile(file) && isTestFile(resolved)) {
        findings.push(`${file} imports ${specifier}, test support, from a module that ships`);
      }
```

Note that `insideOf` compares against the directory plus a trailing slash. A plain prefix check would treat `packages/cart-effect/` as being inside `packages/cart`.

There's a second hole an adversarial review in the repo found. The cart package exports a `./testing` subpath with shared contract suites that import Vitest. To the `exports` map that's a public entry, so application code could import it and drag a test runner into the server bundle. The rule now resolves which file each exported subpath points to, and if that file is test support, only tests may import it.

## Rule: no stale entries, no cycles

Two smaller rules round out the generic set. One flags a workspace package that a manifest declares but no module imports. It sounds cosmetic, but tools that rebuild only "affected" projects read manifests, so a stale entry triggers builds and tests for nothing. The other looks for cycles between packages with a depth-first walk, rotating each cycle to start at its alphabetically first package so the output doesn't depend on traversal order. Two packages that import each other can't be versioned, published or tested apart. They are one package with two manifests.

## The layers, as a table you can diff

The rules above apply to any monorepo. The last rule encodes this one's architecture, and it does it with a deliberately boring table. From `tooling/architecture.ts`:

```ts
export type Layer = 'core' | 'view' | 'comparison' | 'app';

export const LAYERS: Readonly<Record<string, Layer>> = {
  // Framework-free and runtime-free: each stands alone, so any app or runtime can take it.
  '@afa/registry': 'core',
  '@afa/plugins': 'core',
// ...
  // A second implementation kept to measure the first: nothing ships it.
  '@afa/cart-effect': 'comparison',
  // Composition roots: they pick the adapters and wire the rest. Nothing imports an app.
  '@afa/web': 'app',
  '@afa/cart-api': 'app',
// ...
};

export const MAY_DEPEND_ON: Readonly<Record<Layer, readonly Layer[]>> = {
  core: [],
  view: ['core'],
  comparison: ['core'],
  app: ['core', 'view'],
};
```

Cores import nothing from the workspace. Views import cores. Apps import cores and views, and nothing imports an app. Every package gets exactly one layer, and a package with no row is itself a finding, so adding a package forces someone to decide where it sits. The contract assertion carries a message that tells the reader what kind of change this is. From `tooling/workspace.contract.test.ts`:

```ts
  it('follows the layers of tooling/architecture.ts', () => {
    expect(
      layerViolations(edges, LAYERS, MAY_DEPEND_ON),
      'Forgotten: an import against the layers is an architecture change; it goes through LAYERS and MAY_DEPEND_ON, not around them',
    ).toEqual([]);
  });
```

Layers count type-only imports. A type import weighs nothing in the browser, but it still couples two packages: one can't compile or be published without the other. The question layers answer is "who can change without breaking whom", and for that question a type is a dependency.

This split is where the design earns its keep. In a test, the browser cart was switched to the Effect-based comparison package. Two findings were "undeclared dependency", which anyone can fix by editing a manifest. The third was a layer violation, which can only be fixed by editing `architecture.ts`. That edit is an architecture decision, and it shows up in a diff that a reviewer will read.

## A byte budget per route

The workspace contract compares declared imports with written ones. A second contract compares written code with what ships. For each route it collects the `'use client'` modules, bundles them with Rolldown in production mode, and fails if the minified output passes the route's budget. React, React DOM and the Next.js runtime are marked external. They are shared, they change with the framework version, and the team didn't write them.

From `tooling/route-bundle.ts`:

```ts
  const { output } = await build({
    input: ENTRY,
    platform: 'browser',
    write: false,
    external: FRAMEWORK,
    plugins: [clientEntry(islands)],
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
    output: { format: 'esm', minify: true, codeSplitting: false },
    onLog(level, log, handler) {
      // Expected: the directive marks the entry; it means nothing inside one bundle.
      if (log.code === 'MODULE_LEVEL_DIRECTIVE') return;
      handler(level, log);
    },
  });
```

`codeSplitting: false` pulls dynamically imported code into the count, so the budget covers everything a route can send, not just the first load. A small plugin replaces any `'use server'` module with empty stubs, because the browser only ever gets a reference to a Server Action, never its body. Without it, the first measurement counted server-only imports that never ship. The failure message lists the five heaviest modules, so a red test points at the cause instead of just saying "too big".

The numbers here are measurements, not a promise of what users download. The app itself is built by Next.js with Turbopack, whose output format isn't a public API. Rolldown gives stable numbers you can compare across commits.

When the budgets were introduced, the home route measured 9,369 bytes minified against a budget of 16,384. With the Effect-based cart wired in by mistake, it measured 49,901 bytes and the test failed, naming the `effect` internals as the heaviest modules. The budget has moved since. At the repo's current HEAD, budgets live in an append-only ledger where each change records the measurement, an owner and a reason. From `apps/web/src/route-budgets.ledger.ts`:

```ts
  {
    key: '/',
    budget: 16_384,
    measured: 9_369,
    date: '2026-12-03',
    owner: OWNER,
    reason:
      'Chapter 8, the first budgets: a power of two with room for the optimistic checkout of chapter 11, not for a runtime library.',
    adr: 'ADR-0003',
    backfilled: '270be65',
  },
```

That ledger exists because each raise of the home budget looked reasonable on its own, and together they doubled it. A budget isn't meant to stay frozen. What it guarantees is that nobody raises it without a visible line and a reason.

## It has to be fast

None of this works if it runs nightly. Measured for the chapter on a single machine, the two contracts took about a quarter of a second in Vitest. At that speed the checks belong in `npm test`, in a pre-commit hook and on every pull request, where they fail while the bad import is still in your editor.

## Trade-offs and when not to do it

**Home-grown versus ecosystem tools.** The contract is a few hundred lines of TypeScript that someone maintains. In return, each message names the exact step you forgot, and it runs inside the test suite with no extra config. If your monorepo already runs Nx with `@nx/enforce-module-boundaries`, or ESLint with `eslint-plugin-boundaries`, don't duplicate it. Instead, check whether your tool sees relative imports between packages and whether it treats test-only exports differently.

**Layers freeze a shape.** That's the point, but it can also scare a team away from a refactor it actually needs. The table must be easy to change with a reason, not impossible to change.

**A budget measured with another bundler.** It tracks drift between commits. It doesn't tell you the exact bytes a visitor downloads. If you have a contractual performance target, measure the real build.

**Skip it** for a single-package app, where a lint rule over folder paths is enough. Skip it for a prototype whose structure changes daily. And skip the budget if nobody will defend the number in review, because an unowned budget just creeps upward until it means nothing.

## Going further

This article covers the core of chapter 8 of *Advanced Frontend Architecture*. The chapter also covers the review that found holes in the tooling itself, the rules that keep data files and absolute URLs out of client bundles, how the contract guides coding agents to stop at a layer violation instead of editing the table, and a set of review questions for tech leads. All the code is in the companion repository at [github.com/RodrigoCollins/arquitectura-frontend-avanzada](https://github.com/RodrigoCollins/arquitectura-frontend-avanzada). The book is on [Leanpub](https://leanpub.com/advanced-frontend-architecture), where chapter 2 is a free sample, and on [Hotmart](https://go.hotmart.com/R108820564W).
