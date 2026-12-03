import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  clientBoundaryViolations,
  clientEnvReads,
  clientModules,
} from '../../../tooling/client-boundary';

const repo = join(import.meta.dirname, '..', '..', '..');
const roots = [
  join(repo, 'apps', 'web', 'src'),
  join(repo, 'packages', 'registry', 'src'),
  join(repo, 'packages', 'blocks-react', 'src'),
  join(repo, 'packages', 'plugins', 'src'),
  join(repo, 'packages', 'tokens', 'src'),
  join(repo, 'packages', 'ui', 'src'),
  join(repo, 'packages', 'server-functions', 'src'),
];

/**
 * Pinned on purpose: every client island is a decision (bundle weight, a public boundary), so a
 * new `'use client'` file fails here until it is added to this list in the same change.
 */
const CLIENT_ISLANDS = [
  'apps/web/src/cart/browser-cart.tsx',
  'apps/web/src/cart/checkout.tsx',
  'apps/web/src/plugin-host/panel-tabs.tsx',
  'apps/web/src/plugin-host/plugin-boundary.tsx',
  'apps/web/src/plugins/notes/notes-panel.tsx',
  'apps/web/src/plugins/share/share-actions.tsx',
  'apps/web/src/preview/publish-button.tsx',
  'apps/web/src/workspace-view/block-select.tsx',
  'apps/web/src/workspace-view/workspace-view.tsx',
  'packages/blocks-react/src/add-to-cart.tsx',
];

describe('server/client boundary', () => {
  it('lists every client island', () => {
    expect(
      clientModules(roots).map((file) => relative(repo, file)),
      'Forgotten: a new "use client" module must be added to CLIENT_ISLANDS (AGENTS.md, "Client islands")',
    ).toEqual(CLIENT_ISLANDS);
  });

  it('no client module reaches server-only code', () => {
    const violations = clientBoundaryViolations(roots).map(
      ({ chain, specifier }) =>
        `${chain.map((file) => relative(repo, file)).join(' -> ')} imports ${specifier}`,
    );
    expect(
      violations,
      'Forgotten: a "use client" module receives data as props; it never imports a module that reads the server (AGENTS.md, "Client islands")',
    ).toEqual([]);
  });

  it('no client module reads a server environment variable', () => {
    const reads = clientEnvReads(roots).map(
      ({ chain, read }) =>
        `${chain.map((file) => relative(repo, file)).join(' -> ')} reads ${read}`,
    );
    expect(
      reads,
      'Forgotten: a client bundle sees only NEXT_PUBLIC_* variables. Read the secret on the server and pass the island the plain value it needs, or prefix a value that is truly public (AGENTS.md, "Security rules")',
    ).toEqual([]);
  });
});
