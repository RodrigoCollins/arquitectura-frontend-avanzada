import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { LAYERS, MAY_DEPEND_ON } from './architecture';
import {
  dependencyCycles,
  layerViolations,
  loadWorkspace,
  privateImports,
  undeclaredImports,
  unusedDependencies,
  type Workspace,
  workspaceImports,
} from './workspace-graph';

/**
 * `workspace-graph.test.ts` proves each check on a small fixture; this file proves the contract
 * as configured. It loads the real workspace, plants one import in one real package, and runs
 * every check of `workspace.contract.test.ts` with the real `LAYERS`: the real repository plus
 * one mistake must give exactly one finding, with a message that says where and why. A row of
 * `architecture.ts` loosened by accident fails here too.
 */
const real = loadWorkspace(join(import.meta.dirname, '..'));

const plant = (
  name: string,
  file: string,
  source: string,
  declare: readonly string[] = [],
): Workspace => ({
  ...real,
  packages: real.packages.map((pkg) =>
    pkg.name !== name
      ? pkg
      : {
          ...pkg,
          dependencies: [...pkg.dependencies, ...declare],
          files: [...pkg.files, { path: `${pkg.dir}/${file}`, source }],
        },
  ),
});

const findings = (workspace: Workspace): string[] => {
  const edges = workspaceImports(workspace);
  return [
    ...undeclaredImports(workspace),
    ...privateImports(workspace),
    ...unusedDependencies(workspace),
    ...dependencyCycles(edges),
    ...layerViolations(edges, LAYERS, MAY_DEPEND_ON),
  ];
};

describe('the workspace contract, on the real repository plus one planted import', () => {
  it('finds nothing without the plant', () => {
    expect(findings(real)).toEqual([]);
  });

  it('a core that imports a view, declared: the layer, and nothing else', () => {
    const planted = plant('@afa/sync', 'src/progress.ts', "import { Popover } from '@afa/ui';", [
      '@afa/ui',
    ]);
    expect(findings(planted)).toEqual([
      'packages/sync/src/progress.ts: @afa/sync (core) imports @afa/ui (view); the core layer may depend on nothing in the workspace',
    ]);
  });

  it('a view that imports a core it does not declare: hoisting is not a declaration', () => {
    const planted = plant(
      '@afa/ui',
      'src/sync-badge.tsx',
      "import { pushMachine } from '@afa/sync';",
    );
    expect(findings(planted)).toEqual([
      'packages/ui/src/sync-badge.tsx imports @afa/sync, which @afa/ui does not declare',
    ]);
  });

  it('a deep import into another package: the path no exports map stops', () => {
    const planted = plant(
      '@afa/blocks-react',
      'src/engine-view.tsx',
      "import { createSyncEngine } from '../../sync/src/engine';",
    );
    expect(findings(planted)).toEqual([
      'packages/blocks-react/src/engine-view.tsx imports ../../sync/src/engine, which resolves outside @afa/blocks-react (packages/sync/src/engine): import it through the exports of its package',
    ]);
  });

  it('an app imported by another app: two rules, two findings', () => {
    const planted = plant(
      '@afa/cart-api',
      'src/checkout.ts',
      "import { quoteCart } from '@afa/web';",
      ['@afa/web'],
    );
    expect(findings(planted)).toEqual([
      'apps/cart-api/src/checkout.ts imports @afa/web: @afa/web exports no "."',
      'apps/cart-api/src/checkout.ts: @afa/cart-api (app) imports @afa/web (app); the app layer may depend on core, view',
    ]);
  });
});
