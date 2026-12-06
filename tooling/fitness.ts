import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildTokens, deprecationsOf, findDeprecatedUses, sourceFiles } from '@afa/tokens/compiler';
import { componentUses, definitionsIn } from './block-summary.ts';
import { GUARDS } from './guards.ts';

/**
 * Migration fitness: for each migration in flight, how much of the old path is left, counted in
 * the repository on every run. `tooling/ratchet.json` holds the most each count may be, and
 * `fitness.contract.test.ts` lets a count go down, never up (`ratchetFindings`). A migration ends
 * when its count is 0 and its exit, a condition anyone can check, holds: then the old path is
 * removed, with the metric and its line of the ratchet, in one commit.
 */
export interface Use {
  /** Relative to the repository, with `/`. */
  readonly file: string;
  readonly line: number;
  /** What was found there, in a few words. */
  readonly detail: string;
}

export interface Metric {
  /** The key in `tooling/ratchet.json`. */
  readonly id: string;
  /** The decision record that started the migration. */
  readonly adr: string;
  /** The old path, and what replaces it. */
  readonly what: string;
  /** When the old path is removed: a fact anyone can check, never "in the next major version". */
  readonly exit: string;
  /** Every use of the old path in the repository, now. */
  readonly uses: (repo: string) => readonly Use[];
}

const SKIPPED = new Set(['node_modules', '.next', 'dist', '__fixtures__', 'generated']);

/** Every TypeScript module under the roots, tests included, as absolute paths, sorted. */
export function modulesUnder(repo: string, roots: readonly string[]): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      const path = join(dir, entry.name);
      if (entry.isDirectory()) return SKIPPED.has(entry.name) ? [] : walk(path);
      return /\.tsx?$/.test(entry.name) && !entry.name.endsWith('.d.ts') ? [path] : [];
    });
  return roots.flatMap((root) => walk(join(repo, root))).sort();
}

const posixRelative = (repo: string, file: string) => relative(repo, file).split('\\').join('/');

/**
 * The modules that implement the deprecated `component` and test that it still works: the old
 * path's own code, never its callers. The codemod leaves them alone, and they leave the count
 * only when the old path is removed.
 */
export const BLOCK_COMPONENT_KEEPERS: readonly string[] = [
  'packages/registry/src/define-block.ts',
  'packages/registry/src/define-block.test.ts',
  'packages/registry/src/federation.ts',
  'packages/registry/src/federation.test.ts',
  'apps/web/src/remotes/compose.test.ts',
];

/** The modules the block-component codemod and its count read: callers, keepers left out. */
export function blockComponentModules(repo: string, roots: readonly string[]): string[] {
  return modulesUnder(repo, roots).filter(
    (file) => !BLOCK_COMPONENT_KEEPERS.includes(posixRelative(repo, file)),
  );
}

const blockComponent: Metric = {
  id: 'block-component',
  adr: 'ADR-0005',
  what: 'the component of a block definition, renamed to summary',
  exit: 'no use here; then no [remote-deprecated] line for 30 days, when defineBlock and admitRemoteBlocks stop reading component',
  uses(repo) {
    const files = blockComponentModules(repo, ['packages', 'apps']);
    const modules = files.map((file) => ({ file, source: readFileSync(file, 'utf8') }));
    const definitions = definitionsIn(modules);
    return modules.flatMap(({ file, source }) =>
      componentUses(source, file, definitions).map(({ line, kind, fixable }) => ({
        file: posixRelative(repo, file),
        line,
        detail: `${kind}${fixable ? '' : ', for a person'}`,
      })),
    );
  },
};

const tokenSelectInk: Metric = {
  id: 'token-select-ink',
  adr: 'ADR-0004',
  what: 'the design token color.select-ink, renamed to color.on-select in chapter 5',
  exit: 'no use under apps/: the alias leaves compat.tokens.json',
  uses(repo) {
    const built = buildTokens();
    if (!built.ok) throw new Error('fitness: the tokens do not compile; run npm run tokens');
    const deprecations = deprecationsOf(built.compiled).filter(
      ({ path }) => path === 'color.select-ink',
    );
    if (deprecations.length === 0) return [];
    // CSS, TypeScript and JSON: every file the token codemod rewrites.
    return sourceFiles([join(repo, 'apps')]).flatMap((file) =>
      findDeprecatedUses(readFileSync(file, 'utf8'), deprecations).map(({ line, found }) => ({
        file: posixRelative(repo, file),
        line,
        detail: found,
      })),
    );
  },
};

const guardsWithoutAdr: Metric = {
  id: 'guards-without-adr',
  adr: 'ADR-0001',
  what: 'guards of GUARDS that link no decision record',
  exit: 'every guard links the record of the decision it holds',
  uses: () =>
    Object.entries(GUARDS)
      .filter(([, { adrs }]) => adrs === undefined || adrs.length === 0)
      .map(([file, { section }]) => ({ file, line: 1, detail: `no record ("${section}")` })),
};

export const METRICS: readonly Metric[] = [blockComponent, tokenSelectInk, guardsWithoutAdr];

/** Every metric's count, by id. */
export function measure(
  repo: string,
  metrics: readonly Metric[] = METRICS,
): Record<string, number> {
  return Object.fromEntries(metrics.map((metric) => [metric.id, metric.uses(repo).length]));
}
