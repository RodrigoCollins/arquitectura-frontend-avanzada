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
  workspaceImports,
} from './workspace-graph';

/**
 * The workspace contract: the import graph the modules write is the graph the manifests declare,
 * it goes through each package's `exports`, it has no cycle, and it follows the layers of
 * `architecture.ts`. AGENTS.md, "Workspace boundaries", says why each rule exists.
 */
const workspace = loadWorkspace(join(import.meta.dirname, '..'));
const edges = workspaceImports(workspace);

describe('workspace contract', () => {
  it('places every package in a layer, and names no package that does not exist', () => {
    const names = workspace.packages.map(({ name }) => name).sort();
    expect(
      names.filter((name) => LAYERS[name] === undefined),
      'Forgotten: step 2 of "Adding a package". Give it a row in LAYERS of tooling/architecture.ts',
    ).toEqual([]);
    expect(Object.keys(LAYERS).filter((name) => !names.includes(name))).toEqual([]);
  });

  it('declares every package a module imports', () => {
    expect(
      undeclaredImports(workspace),
      'Forgotten: a module imports only what its package.json declares; hoisting is not a declaration (AGENTS.md, "Workspace boundaries")',
    ).toEqual([]);
  });

  it('imports another package only through its exports', () => {
    expect(
      privateImports(workspace),
      'Forgotten: import another package by its name and a subpath of its exports, never by a path; a testing export is for tests only (AGENTS.md, "Workspace boundaries")',
    ).toEqual([]);
  });

  it('declares no workspace package it does not import', () => {
    expect(
      unusedDependencies(workspace),
      'Forgotten: remove the dependency from package.json; the manifests are the graph a reader and the tools see',
    ).toEqual([]);
  });

  it('has no cycle between packages', () => {
    expect(
      dependencyCycles(edges),
      'Forgotten: two packages that import each other are one package; move the shared part down a layer',
    ).toEqual([]);
  });

  it('follows the layers of tooling/architecture.ts', () => {
    expect(
      layerViolations(edges, LAYERS, MAY_DEPEND_ON),
      'Forgotten: an import against the layers is an architecture change; it goes through LAYERS and MAY_DEPEND_ON, not around them',
    ).toEqual([]);
  });
});
