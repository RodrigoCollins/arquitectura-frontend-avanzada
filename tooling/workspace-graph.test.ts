import { describe, expect, it } from 'vitest';
import {
  dependencyCycles,
  exportsMapOf,
  layerViolations,
  packageNameOf,
  privateImports,
  undeclaredImports,
  unusedDependencies,
  type Workspace,
  type WorkspacePackage,
  workspaceImports,
} from './workspace-graph';

const pkg = (
  name: string,
  dir: string,
  files: Record<string, string>,
  manifest: Partial<Pick<WorkspacePackage, 'dependencies' | 'devDependencies' | 'exports'>> = {},
): WorkspacePackage => ({
  name,
  dir,
  dependencies: manifest.dependencies ?? [],
  devDependencies: manifest.devDependencies ?? [],
  exports: manifest.exports ?? { '.': './src/index.ts' },
  files: Object.entries(files).map(([path, source]) => ({ path: `${dir}/${path}`, source })),
});

/** The repository root: its files are the tooling, its devDependencies the shared tools. */
const root = (files: Record<string, string> = {}, devDependencies: string[] = []) => ({
  name: 'repo',
  dir: '',
  dependencies: [],
  devDependencies,
  exports: {},
  files: Object.entries(files).map(([path, source]) => ({ path, source })),
});

const workspace = (packages: WorkspacePackage[], rootPackage = root()): Workspace => ({
  root: rootPackage,
  packages,
});

describe('packageNameOf', () => {
  it('drops the subpath of a bare specifier, scoped or not', () => {
    expect(packageNameOf('@afa/cart/testing')).toBe('@afa/cart');
    expect(packageNameOf('@afa/cart')).toBe('@afa/cart');
    expect(packageNameOf('react/jsx-runtime')).toBe('react');
    expect(packageNameOf('zod')).toBe('zod');
  });
});

describe('undeclaredImports', () => {
  it('lets the build config at a package root import its dev dependencies, and nothing deeper', () => {
    const ws = workspace([
      pkg(
        '@afa/remote',
        'apps/remote',
        {
          'vite.config.ts': "import { defineConfig } from 'vite';",
          'src/vite.config.ts': "import { defineConfig } from 'vite';",
          'src/blocks.ts': "import { build } from 'vite';",
        },
        { devDependencies: ['vite'] },
      ),
    ]);
    expect(undeclaredImports(ws)).toEqual([
      'apps/remote/src/vite.config.ts imports vite, which @afa/remote declares only in devDependencies',
      'apps/remote/src/blocks.ts imports vite, which @afa/remote declares only in devDependencies',
    ]);
  });

  it('finds a package a module imports without declaring it: a phantom dependency', () => {
    const ws = workspace([
      pkg('@afa/views', 'packages/views', {
        'src/card.ts': "import { z } from 'zod';\nimport type { A } from 'react';",
      }),
    ]);
    expect(undeclaredImports(ws)).toEqual([
      'packages/views/src/card.ts imports zod, which @afa/views does not declare',
      'packages/views/src/card.ts imports react, which @afa/views does not declare',
    ]);
  });

  it('accepts dependencies and peer dependencies in source, and dev dependencies in tests only', () => {
    const ws = workspace([
      pkg(
        '@afa/views',
        'packages/views',
        {
          'src/card.ts': "import { z } from 'zod';\nimport { useState } from 'react';",
          'src/card.test.ts': "import fc from 'fast-check';\nimport { z } from 'zod';",
          'src/__testing__/data.ts': "import fc from 'fast-check';",
        },
        { dependencies: ['zod', 'react'], devDependencies: ['fast-check'] },
      ),
    ]);
    expect(undeclaredImports(ws)).toEqual([]);
  });

  it('names a dev dependency that a source module needs at run time', () => {
    const ws = workspace([
      pkg(
        '@afa/views',
        'packages/views',
        { 'src/card.ts': "import fc from 'fast-check';" },
        { devDependencies: ['fast-check'] },
      ),
    ]);
    expect(undeclaredImports(ws)).toEqual([
      'packages/views/src/card.ts imports fast-check, which @afa/views declares only in devDependencies',
    ]);
  });

  it('lets tests use the tools of the root, and node: modules anywhere', () => {
    const ws = workspace(
      [
        pkg('@afa/views', 'packages/views', {
          'src/card.test.ts': "import { it } from 'vitest';\nimport { join } from 'node:path';",
          'src/card.ts': "import { readFileSync } from 'node:fs';",
        }),
      ],
      root({}, ['vitest']),
    );
    expect(undeclaredImports(ws)).toEqual([]);
  });

  it('holds the root to its own devDependencies, and lets it reach every workspace package', () => {
    const ws = workspace(
      [pkg('@afa/cart', 'packages/cart', {})],
      root(
        {
          'tooling/measure.ts':
            "import { build } from 'rolldown';\nimport { cart } from '@afa/cart';",
          'tooling/effect.ts': "import { Effect } from 'effect';",
        },
        ['rolldown'],
      ),
    );
    expect(undeclaredImports(ws)).toEqual([
      'tooling/effect.ts imports effect, which repo does not declare',
    ]);
  });
});

describe('privateImports', () => {
  const cart = pkg(
    '@afa/cart',
    'packages/cart',
    { 'src/index.ts': '', 'src/cart.ts': '' },
    {
      exports: {
        '.': './src/index.ts',
        './money': './src/money.ts',
        './testing': './src/testing/index.ts',
      },
    },
  );
  const registry = pkg(
    '@afa/registry',
    'packages/registry',
    {},
    { exports: { '.': './src/index.ts', './blocks/*': './src/blocks/*/index.ts' } },
  );
  const web = (source: string, file = 'src/page.ts') =>
    pkg('@afa/web', 'apps/web', { [file]: source }, { exports: {} });

  it('accepts the subpaths a package exports, wildcards included', () => {
    const ws = workspace([
      cart,
      registry,
      web(
        "import { a } from '@afa/cart';\nimport { b } from '@afa/cart/money';\nimport { hero } from '@afa/registry/blocks/hero';",
      ),
    ]);
    expect(privateImports(ws)).toEqual([]);
  });

  it('finds a subpath the package does not export, and a package that exports nothing', () => {
    const ws = workspace([
      cart,
      pkg('@afa/api', 'apps/api', {}, { exports: {} }),
      web("import { cartOf } from '@afa/cart/src/cart';\nimport { handler } from '@afa/api';"),
    ]);
    expect(privateImports(ws)).toEqual([
      'apps/web/src/page.ts imports @afa/cart/src/cart: @afa/cart exports no "./src/cart"',
      'apps/web/src/page.ts imports @afa/api: @afa/api exports no "."',
    ]);
  });

  it('finds a relative path that leaves its package, the deep import the exports cannot stop', () => {
    const ws = workspace([cart, web("import { cartOf } from '../../../packages/cart/src/cart';")]);
    expect(privateImports(ws)).toEqual([
      'apps/web/src/page.ts imports ../../../packages/cart/src/cart, which resolves outside @afa/web (packages/cart/src/cart): import it through the exports of its package',
    ]);
  });

  it('lets a test reach the repository tooling, and nothing else outside its package', () => {
    const ws = workspace([
      cart,
      web(
        "import { importsOf } from '../../../tooling/client-boundary';\nimport { cartOf } from '../../../packages/cart/src/cart';",
        'src/page.test.ts',
      ),
    ]);
    expect(privateImports(ws)).toEqual([
      'apps/web/src/page.test.ts imports ../../../packages/cart/src/cart, which resolves outside @afa/web (packages/cart/src/cart): import it through the exports of its package',
    ]);
  });

  it('keeps test support out of shipping modules: a testing export is for tests', () => {
    const ws = workspace([
      cart,
      web("import { cartRepositoryContract } from '@afa/cart/testing';"),
      web("import { cartRepositoryContract } from '@afa/cart/testing';", 'src/cart.test.ts'),
    ]);
    expect(privateImports(ws)).toEqual([
      'apps/web/src/page.ts imports @afa/cart/testing, test support of @afa/cart, from a module that ships',
    ]);
  });

  it('keeps test support out of shipping modules inside a package too', () => {
    const ws = workspace([
      pkg('@afa/registry', 'packages/registry', {
        'src/registry.ts': "import { validProps } from './__testing__/valid-props';",
        'src/registry.test.ts': "import { validProps } from './__testing__/valid-props';",
      }),
    ]);
    expect(privateImports(ws)).toEqual([
      'packages/registry/src/registry.ts imports ./__testing__/valid-props, test support, from a module that ships',
    ]);
  });

  it('keeps the root out of the packages too', () => {
    const ws = workspace(
      [cart],
      root({ 'tooling/measure.ts': "import { cartOf } from '../packages/cart/src/cart';" }),
    );
    expect(privateImports(ws)).toEqual([
      'tooling/measure.ts imports ../packages/cart/src/cart, which resolves outside repo (packages/cart/src/cart): import it through the exports of its package',
    ]);
  });
});

describe('workspaceImports', () => {
  it('lists each import of a workspace package by a source module, type-only included, tests excluded', () => {
    const ws = workspace([
      pkg('@afa/cart', 'packages/cart', {}),
      pkg('@afa/views', 'packages/views', {
        'src/card.ts': "import type { Cart } from '@afa/cart';\nimport { z } from 'zod';",
        'src/card.test.ts': "import { cartOf } from '@afa/cart/testing';",
      }),
    ]);
    expect(workspaceImports(ws)).toEqual([
      { from: '@afa/views', to: '@afa/cart', file: 'packages/views/src/card.ts' },
    ]);
  });
});

describe('unusedDependencies', () => {
  it('finds a declared workspace dependency no module imports, so the manifests stay the real graph', () => {
    const ws = workspace([
      pkg('@afa/cart', 'packages/cart', {}),
      pkg('@afa/ui', 'packages/ui', {}),
      pkg(
        '@afa/web',
        'apps/web',
        { 'src/page.test.ts': "import { cartOf } from '@afa/cart';" },
        { dependencies: ['@afa/cart', '@afa/ui', 'zod'] },
      ),
    ]);
    expect(unusedDependencies(ws)).toEqual([
      '@afa/web declares @afa/ui, but none of its modules imports it',
    ]);
  });
});

describe('dependencyCycles', () => {
  it('finds each cycle once, starting at its first package in order', () => {
    const edges = [
      { from: '@afa/b', to: '@afa/c', file: 'b.ts' },
      { from: '@afa/c', to: '@afa/a', file: 'c.ts' },
      { from: '@afa/a', to: '@afa/b', file: 'a.ts' },
      { from: '@afa/d', to: '@afa/a', file: 'd.ts' },
    ];
    expect(dependencyCycles(edges)).toEqual(['@afa/a -> @afa/b -> @afa/c -> @afa/a']);
  });

  it('finds no cycle in a graph that only fans in', () => {
    const edges = [
      { from: '@afa/web', to: '@afa/cart', file: 'w.ts' },
      { from: '@afa/api', to: '@afa/cart', file: 'a.ts' },
      { from: '@afa/web', to: '@afa/views', file: 'w.ts' },
      { from: '@afa/views', to: '@afa/cart', file: 'v.ts' },
    ];
    expect(dependencyCycles(edges)).toEqual([]);
  });
});

describe('layerViolations', () => {
  const layers = { '@afa/cart': 'core', '@afa/views': 'view', '@afa/web': 'app' } as const;
  const mayDependOn = { core: [], view: ['core'], app: ['core', 'view'] } as const;

  it('accepts imports that follow the declared layers', () => {
    const edges = [
      { from: '@afa/web', to: '@afa/views', file: 'apps/web/src/page.ts' },
      { from: '@afa/views', to: '@afa/cart', file: 'packages/views/src/card.ts' },
    ];
    expect(layerViolations(edges, layers, mayDependOn)).toEqual([]);
  });

  it('names the file of an import against the layers, and what its layer may depend on', () => {
    const edges = [
      { from: '@afa/cart', to: '@afa/views', file: 'packages/cart/src/cart.ts' },
      { from: '@afa/views', to: '@afa/web', file: 'packages/views/src/card.ts' },
    ];
    expect(layerViolations(edges, layers, mayDependOn)).toEqual([
      'packages/cart/src/cart.ts: @afa/cart (core) imports @afa/views (view); the core layer may depend on nothing in the workspace',
      'packages/views/src/card.ts: @afa/views (view) imports @afa/web (app); the view layer may depend on core',
    ]);
  });

  it('names a package with no layer', () => {
    const edges = [{ from: '@afa/new', to: '@afa/cart', file: 'packages/new/src/a.ts' }];
    expect(layerViolations(edges, layers, mayDependOn)).toEqual([
      'packages/new/src/a.ts: @afa/new has no layer',
    ]);
  });
});

describe('exportsMapOf', () => {
  it('reads every form of exports as a map from subpath to file', () => {
    expect(exportsMapOf('./src/index.ts')).toEqual({ '.': './src/index.ts' });
    expect(exportsMapOf({ import: './src/index.js', types: './src/index.d.ts' })).toEqual({
      '.': './src/index.js',
    });
    expect(
      exportsMapOf({ '.': './src/index.ts', './testing': { default: './src/testing/index.ts' } }),
    ).toEqual({ '.': './src/index.ts', './testing': './src/testing/index.ts' });
    expect(exportsMapOf(undefined)).toEqual({});
  });
});
