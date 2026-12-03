import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join, posix } from 'node:path';
import { importsOf } from './client-boundary';

/**
 * The workspace as a graph: each package, what its manifest declares and what its modules import.
 * The checks below are pure functions of it, so a test can hand them a workspace of a few strings;
 * `loadWorkspace` reads the real one from the disk.
 */
export interface SourceFile {
  /** Relative to the repository root, with `/`. */
  readonly path: string;
  readonly source: string;
}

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

/** One import of a workspace package by a source module of another. */
export interface WorkspaceImport {
  readonly from: string;
  readonly to: string;
  /** The first module of `from` that holds the import. */
  readonly file: string;
}

/** Tests and the modules that only tests import (`__testing__/`, a `testing/` export). */
export const isTestFile = (path: string): boolean =>
  /\.test(-d)?\.tsx?$/.test(path) || /(^|\/)(__testing__|testing)\//.test(path);

/** A build tool's config at a package root (`apps/remote/vite.config.ts`): it runs at build time. */
const isBuildConfig = (pkg: WorkspacePackage, path: string): boolean =>
  path.startsWith(`${pkg.dir}/`) && /^[a-z-]+\.config\.ts$/.test(path.slice(pkg.dir.length + 1));

/** The package a bare specifier names: `@scope/name` or `name`, without its subpath. */
export function packageNameOf(specifier: string): string {
  const parts = specifier.split('/');
  return specifier.startsWith('@') ? parts.slice(0, 2).join('/') : (parts[0] ?? specifier);
}

const isBare = (specifier: string) => !specifier.startsWith('.') && !specifier.startsWith('/');
const isBuiltin = (specifier: string) => specifier.startsWith('node:');

const importsIn = (pkg: WorkspacePackage) =>
  pkg.files.flatMap((file) =>
    importsOf(file.source, file.path).map(({ specifier }) => ({ file: file.path, specifier })),
  );

/**
 * Every bare import a package's manifest does not declare. npm hoists every dependency of the
 * workspace to the root `node_modules`, so such an import resolves today and breaks the day the
 * package that does declare it drops it. A source module may import `dependencies` and
 * `peerDependencies`; a test also its `devDependencies` and the root's (the shared tools), and a
 * build config at the package's root its own `devDependencies` (the bundler a remote builds
 * with). The root's modules (the tooling) are all tools, and may import any workspace package.
 */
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

/** The file `exports` maps `subpath` to (`.`, `./testing`), directly or by a `*` pattern; or null. */
function exportedFile(
  exportsMap: Readonly<Record<string, string>>,
  subpath: string,
): string | null {
  for (const [key, target] of Object.entries(exportsMap)) {
    if (key === subpath) return target;
    const [prefix, suffix, ...more] = key.split('*');
    if (prefix === undefined || suffix === undefined || more.length > 0) continue;
    if (
      subpath.length > prefix.length + suffix.length &&
      subpath.startsWith(prefix) &&
      subpath.endsWith(suffix)
    ) {
      return target.replace('*', subpath.slice(prefix.length, subpath.length - suffix.length));
    }
  }
  return null;
}

/** The first file of a target: a path, or the `default` (else first) branch of its conditions. */
function targetFile(target: unknown): string | null {
  if (typeof target === 'string') return target;
  if (typeof target !== 'object' || target === null) return null;
  const conditions = target as Record<string, unknown>;
  for (const value of [conditions['default'], ...Object.values(conditions)]) {
    const file = targetFile(value);
    if (file !== null) return file;
  }
  return null;
}

/**
 * A manifest's `exports` as a map from subpath to file, whatever its form: a string (the `.`
 * export), an object of conditions (`{ import, types }`, also the `.` export) or a map of
 * subpaths whose targets may be conditions.
 */
export function exportsMapOf(exportsField: unknown): Record<string, string> {
  if (exportsField === undefined || exportsField === null) return {};
  const keys = typeof exportsField === 'object' ? Object.keys(exportsField) : [];
  if (typeof exportsField === 'string' || !keys.some((key) => key.startsWith('.'))) {
    const file = targetFile(exportsField);
    return file === null ? {} : { '.': file };
  }
  const map: Record<string, string> = {};
  for (const key of keys) {
    const file = targetFile((exportsField as Record<string, unknown>)[key]);
    if (file !== null) map[key] = file;
  }
  return map;
}

const insideOf = (dir: string, path: string) => dir === '' || path.startsWith(`${dir}/`);

/**
 * Every import that reaches into another package instead of through its `exports`: a subpath the
 * package does not export, or a relative path that leaves the importer's package. The second is
 * the one the `exports` map cannot stop, because a relative path never reads it. A test may reach
 * the repository's `tooling/`; the root may reach nothing inside a package. And a test-support
 * export (`@afa/cart/testing`) is public for tests only: a module that ships may not import it.
 */
export function privateImports(workspace: Workspace): string[] {
  const byName = new Map(workspace.packages.map((pkg) => [pkg.name, pkg]));
  const packageDirs = workspace.packages.map(({ dir }) => dir);
  const findings: string[] = [];
  for (const pkg of [...workspace.packages, workspace.root]) {
    for (const { file, specifier } of importsIn(pkg)) {
      if (isBare(specifier)) {
        const target = byName.get(packageNameOf(specifier));
        if (target === undefined) continue;
        const subpath = `.${specifier.slice(target.name.length)}`;
        const exported = exportedFile(target.exports, subpath);
        if (exported === null) {
          findings.push(`${file} imports ${specifier}: ${target.name} exports no "${subpath}"`);
        } else if (!isTestFile(file) && pkg !== workspace.root && isTestFile(exported)) {
          findings.push(
            `${file} imports ${specifier}, test support of ${target.name}, from a module that ships`,
          );
        }
        continue;
      }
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
    }
  }
  return findings;
}

/**
 * The package graph as the modules write it: one entry per pair of packages, with the first
 * source module that holds the import. Type-only imports count (they couple the packages and the
 * compiler resolves them); tests do not (a test may import its package's test support).
 */
export function workspaceImports(workspace: Workspace): WorkspaceImport[] {
  const names = new Set(workspace.packages.map(({ name }) => name));
  const found = new Map<string, WorkspaceImport>();
  for (const pkg of workspace.packages) {
    for (const { file, specifier } of importsIn(pkg)) {
      if (isTestFile(file) || !isBare(specifier)) continue;
      const to = packageNameOf(specifier);
      const key = `${pkg.name}\0${to}`;
      if (to === pkg.name || !names.has(to) || found.has(key)) continue;
      found.set(key, { from: pkg.name, to, file });
    }
  }
  return [...found.values()];
}

/**
 * Every workspace package a manifest declares and no module of the package imports. The manifests
 * are the graph npm, the CI cache and a reader see; a stale entry makes them lie.
 */
export function unusedDependencies(workspace: Workspace): string[] {
  const names = new Set(workspace.packages.map(({ name }) => name));
  return workspace.packages.flatMap((pkg) => {
    const imported = new Set(
      importsIn(pkg)
        .map(({ specifier }) => specifier)
        .filter(isBare)
        .map(packageNameOf),
    );
    return [...pkg.dependencies, ...pkg.devDependencies]
      .filter((name) => names.has(name) && !imported.has(name))
      .map((name) => `${pkg.name} declares ${name}, but none of its modules imports it`);
  });
}

/** Each cycle of the package graph once, as `a -> b -> a`, starting at its first package. */
export function dependencyCycles(edges: readonly WorkspaceImport[]): string[] {
  const next = new Map<string, string[]>();
  for (const { from, to } of edges) next.set(from, [...(next.get(from) ?? []), to].sort());
  const cycles = new Set<string>();
  const walk = (node: string, path: readonly string[]) => {
    const at = path.indexOf(node);
    if (at !== -1) {
      const cycle = path.slice(at);
      const first = cycle.indexOf([...cycle].sort()[0] ?? node);
      const rotated = [...cycle.slice(first), ...cycle.slice(0, first)];
      cycles.add([...rotated, rotated[0]].join(' -> '));
      return;
    }
    for (const target of next.get(node) ?? []) walk(target, [...path, node]);
  };
  for (const node of [...next.keys()].sort()) walk(node, []);
  return [...cycles].sort();
}

/**
 * Every import across layers that the architecture does not allow, at the module that writes it.
 * `layers` places each package; `mayDependOn` lists, for each layer, the layers it may import. A
 * package with no layer is a finding: a new package is a decision about where it sits.
 */
export function layerViolations<Layer extends string>(
  edges: readonly WorkspaceImport[],
  layers: Readonly<Record<string, Layer>>,
  mayDependOn: Readonly<Record<Layer, readonly Layer[]>>,
): string[] {
  const findings: string[] = [];
  const unplaced = new Set<string>();
  for (const { from, to, file } of edges) {
    const fromLayer = layers[from];
    const toLayer = layers[to];
    for (const [name, layer] of [
      [from, fromLayer],
      [to, toLayer],
    ] as const) {
      if (layer === undefined && !unplaced.has(name)) {
        unplaced.add(name);
        findings.push(`${file}: ${name} has no layer`);
      }
    }
    if (fromLayer === undefined || toLayer === undefined) continue;
    const allowed = mayDependOn[fromLayer];
    if (allowed.includes(toLayer)) continue;
    const may = allowed.length === 0 ? 'nothing in the workspace' : allowed.join(', ');
    findings.push(
      `${file}: ${from} (${fromLayer}) imports ${to} (${toLayer}); the ${fromLayer} layer may depend on ${may}`,
    );
  }
  return findings;
}

const SKIP = new Set(['node_modules', '.next', '.git', '__fixtures__', 'dist']);

/** The TypeScript modules under `dir`, relative to `rootDir`; declarations excluded. */
function sourcesUnder(rootDir: string, dir: string): SourceFile[] {
  const absolute = join(rootDir, dir);
  if (!existsSync(absolute)) return [];
  return readdirSync(absolute, { withFileTypes: true }).flatMap((entry) => {
    const path = dir === '' ? entry.name : `${dir}/${entry.name}`;
    if (entry.isDirectory()) return SKIP.has(entry.name) ? [] : sourcesUnder(rootDir, path);
    if (!/\.tsx?$/.test(entry.name) || entry.name.endsWith('.d.ts')) return [];
    return [{ path, source: readFileSync(join(rootDir, path), 'utf8') }];
  });
}

interface Manifest {
  readonly name: string;
  readonly workspaces?: readonly string[];
  readonly exports?: unknown;
  readonly dependencies?: Readonly<Record<string, string>>;
  readonly peerDependencies?: Readonly<Record<string, string>>;
  readonly devDependencies?: Readonly<Record<string, string>>;
}

const manifestOf = (rootDir: string, dir: string): Manifest =>
  JSON.parse(readFileSync(join(rootDir, dir, 'package.json'), 'utf8'));

const packageOf = (manifest: Manifest, dir: string, files: SourceFile[]): WorkspacePackage => ({
  name: manifest.name,
  dir,
  dependencies: Object.keys({ ...manifest.dependencies, ...manifest.peerDependencies }).sort(),
  devDependencies: Object.keys(manifest.devDependencies ?? {}).sort(),
  exports: exportsMapOf(manifest.exports),
  files,
});

/**
 * The workspace on the disk: each folder the root's `workspaces` globs name (`packages/*`), and
 * the root itself with `tooling/` and its own config modules. Fixtures are data, not modules.
 */
export function loadWorkspace(rootDir: string): Workspace {
  const rootManifest = manifestOf(rootDir, '');
  const dirs = (rootManifest.workspaces ?? []).flatMap((glob) => {
    const parent = glob.replace(/\/\*$/, '');
    if (parent === glob) return [glob];
    return readdirSync(join(rootDir, parent), { withFileTypes: true })
      .filter(
        (entry) =>
          entry.isDirectory() && existsSync(join(rootDir, parent, entry.name, 'package.json')),
      )
      .map((entry) => `${parent}/${entry.name}`);
  });
  const packages = dirs
    .sort()
    .map((dir) => packageOf(manifestOf(rootDir, dir), dir, sourcesUnder(rootDir, dir)));
  const rootFiles = [
    ...readdirSync(rootDir, { withFileTypes: true })
      .filter((entry) => entry.isFile() && /\.tsx?$/.test(entry.name))
      .map((entry) => ({
        path: entry.name,
        source: readFileSync(join(rootDir, entry.name), 'utf8'),
      })),
    ...sourcesUnder(rootDir, 'tooling'),
  ];
  return { root: packageOf(rootManifest, '', rootFiles), packages };
}
