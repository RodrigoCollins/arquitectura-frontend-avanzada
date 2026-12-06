/**
 * What a change asks of its reviewer, by path. Most of a change is code that the guards and the
 * tests check; a few files are decisions, and no test can say whether a decision is right. A
 * change written by an agent is reviewed the same way, and these are the files where an agent
 * must not be the last word: `.github/CODEOWNERS` requires the owner's review on each, and
 * `review-map.contract.test.ts` holds it to `DECISIONS`.
 */
export interface Decision {
  /** A file, or a folder ending in `/`, relative to the repository. */
  readonly path: string;
  readonly what: string;
}

export const DECISIONS: readonly Decision[] = [
  { path: 'docs/adr/', what: 'decision records' },
  { path: 'tooling/architecture.ts', what: 'the layers of the workspace' },
  { path: 'tooling/guards.ts', what: 'the guards, and the decisions each holds' },
  { path: 'tooling/ratchet.json', what: 'what is left of each migration' },
  { path: 'apps/web/src/route-budgets.ledger.ts', what: 'the client budget of each route' },
  { path: 'apps/web/src/performance/budgets.ts', what: 'the built shell budget of each route' },
  { path: 'apps/web/src/ai/evals/eval-case.ts', what: 'the eval thresholds' },
  { path: 'AGENTS.md', what: 'what every agent and person is told' },
  { path: '.claude/skills/', what: 'the golden paths, as skills' },
  { path: '.github/', what: 'CI, and who reviews what' },
];

const matches = (file: string, path: string) =>
  path.endsWith('/') ? file.startsWith(path) : file === path;

/** The changed files, split by what each asks of a reviewer. */
export function reviewMap(
  changed: readonly string[],
  scope: { readonly decisions: readonly Decision[]; readonly guards: readonly string[] },
): { decisions: string[]; guards: string[]; code: string[] } {
  const map = { decisions: [] as string[], guards: [] as string[], code: [] as string[] };
  for (const file of [...changed].sort()) {
    const decision = scope.decisions.find(({ path }) => matches(file, path));
    if (decision !== undefined) map.decisions.push(`${file} (${decision.what})`);
    else if (scope.guards.includes(file)) map.guards.push(file);
    else map.code.push(file);
  }
  return map;
}

/** How each count of `tooling/ratchet.json` moved between two versions of it. */
export function ratchetMoves(
  before: Readonly<Record<string, number>>,
  after: Readonly<Record<string, number>>,
): string[] {
  const ids = [...new Set([...Object.keys(before), ...Object.keys(after)])].sort();
  return ids.flatMap((id) => {
    const [was, is] = [before[id], after[id]];
    if (was === undefined) return [`${id}: new, at ${is}`];
    if (is === undefined) return [`${id}: removed (its migration ended)`];
    if (was === is) return [];
    return [`${id}: ${was} -> ${is}${is > was ? ', UP: a ratchet only goes down; ask why' : ''}`];
  });
}

/** What `.github/CODEOWNERS` and `DECISIONS` disagree on: each decision has an owner's line. */
export function codeownersFindings(codeowners: string, decisions: readonly Decision[]): string[] {
  const owned = codeowners
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line !== '' && !line.startsWith('#'))
    .map((line) => (line.split(/\s+/)[0] ?? '').replace(/^\//, ''));
  return [
    ...decisions
      .filter(({ path }) => !owned.includes(path))
      .map(({ path }) => `${path} is a decision and has no line in .github/CODEOWNERS`),
    ...owned
      .filter((path) => !decisions.some((decision) => decision.path === path))
      .map(
        (path) =>
          `${path} is owned in .github/CODEOWNERS and is not a decision of DECISIONS (tooling/review-map.ts)`,
      ),
  ];
}
