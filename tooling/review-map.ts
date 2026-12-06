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

/** The person who reviews every decision. */
export const OWNER = '@RodrigoCollins';

export const DECISIONS: readonly Decision[] = [
  { path: 'docs/adr/', what: 'decision records' },
  { path: 'tooling/architecture.ts', what: 'the layers of the workspace' },
  { path: 'tooling/guards.ts', what: 'the guards, and the decisions each holds' },
  { path: 'tooling/ratchet.json', what: 'what is left of each migration' },
  { path: 'tooling/fitness.ts', what: 'each migration: its exit and its keepers' },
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
    if (is === undefined) {
      return [
        was === 0
          ? `${id}: removed at 0 (its migration ended)`
          : `${id}: removed at ${was}, not at 0: a migration ends at 0; ask why`,
      ];
    }
    if (was === is) return [];
    return [`${id}: ${was} -> ${is}${is > was ? ', UP: a ratchet only goes down; ask why' : ''}`];
  });
}

/**
 * What `.github/CODEOWNERS` and `DECISIONS` disagree on: each decision's line names the owner
 * (the last line for a path wins, as GitHub reads it), and no other path is owned.
 */
export function codeownersFindings(
  codeowners: string,
  decisions: readonly Decision[],
  owner: string,
): string[] {
  const owners = new Map<string, string[]>();
  for (const line of codeowners.split('\n')) {
    const [path, ...names] = line.trim().split(/\s+/);
    if (path === undefined || path === '' || path.startsWith('#')) continue;
    owners.set(path.replace(/^\//, ''), names);
  }
  return [
    ...decisions.flatMap(({ path }) => {
      const names = owners.get(path);
      if (names === undefined)
        return [`${path} is a decision and has no line in .github/CODEOWNERS`];
      return names.includes(owner)
        ? []
        : [
            `${path} is not reviewed by ${owner} in .github/CODEOWNERS (the last line for a path wins)`,
          ];
    }),
    ...[...owners.keys()]
      .filter((path) => !decisions.some((decision) => decision.path === path))
      .map(
        (path) =>
          `${path} is owned in .github/CODEOWNERS and is not a decision of DECISIONS (tooling/review-map.ts)`,
      ),
  ];
}

/**
 * The decision records a change edits or deletes, from `git diff --name-status`. A record on the
 * base branch is history: a new decision supersedes it, and its text stays as it was.
 */
export function editedRecords(
  changes: readonly { readonly status: string; readonly file: string }[],
): string[] {
  return changes
    .filter(({ status, file }) => file.startsWith('docs/adr/') && /^[MDR]/.test(status))
    .map(({ status, file }) => `${file} (${status.startsWith('D') ? 'deleted' : 'edited'})`)
    .sort();
}
