/**
 * `npm run review -- <base>`: what this branch asks of its reviewer, from where it left `<base>`
 * (their merge base) to the working tree, untracked files included. The decisions first (the
 * files of `DECISIONS`, which an owner reviews), then the guards and their code, then the rest,
 * the decision records it edits or deletes, and how each count of `tooling/ratchet.json` moved.
 * Node runs this TypeScript as is (type stripping), so it imports with `.ts` extensions.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUARDS } from './guards.ts';
import { DECISIONS, editedRecords, ratchetMoves, reviewMap } from './review-map.ts';

const repo = join(import.meta.dirname, '..');
const base = process.argv[2] ?? 'origin/main';
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });

const from = git('merge-base', base, 'HEAD').trim();
// NUL-separated: a path with a space or an accent is not quoted.
const fields = (text: string) => text.split('\0').filter((field) => field !== '');
const statuses: { status: string; file: string }[] = [];
const entries = fields(git('diff', '--name-status', '-z', '--no-renames', from));
for (let index = 0; index + 1 < entries.length; index += 2) {
  statuses.push({ status: entries[index] ?? '', file: entries[index + 1] ?? '' });
}
for (const file of fields(git('ls-files', '--others', '--exclude-standard', '-z'))) {
  statuses.push({ status: 'A', file });
}
const changed = statuses.map(({ file }) => file);
// A guard's code is the guard: the checks under tooling/ and the proofs read as guards.
const guards = [
  ...Object.keys(GUARDS),
  ...Object.values(GUARDS).flatMap(({ proof }) => (proof === null ? [] : [proof])),
  ...changed.filter((file) => file.startsWith('tooling/')),
];
const map = reviewMap(changed, { decisions: DECISIONS, guards });

console.log(`${changed.length} files changed since ${base} (merge base ${from.slice(0, 7)}).`);
console.log(`\nDecisions (${map.decisions.length}): read these first; the owner reviews them.`);
for (const line of map.decisions) console.log(`  ${line}`);
console.log(`\nGuards (${map.guards.length}): read their diff before the code they guard.`);
for (const line of map.guards) console.log(`  ${line}`);
console.log(`\nCode (${map.code.length}): what the guards and the tests check.`);

const edited = editedRecords(statuses);
if (edited.length > 0) {
  console.log(
    `\nRecords edited (${edited.length}): a record on ${base} is superseded, never edited.`,
  );
  for (const line of edited) console.log(`  ${line}`);
}

const read = (text: string): Record<string, number> => JSON.parse(text);
let before: Record<string, number> = {};
try {
  before = read(git('show', `${from}:tooling/ratchet.json`));
} catch {
  // No ratchet at the base: every count is new.
}
const moves = ratchetMoves(
  before,
  read(readFileSync(join(repo, 'tooling', 'ratchet.json'), 'utf8')),
);
console.log(`\nRatchet (${moves.length} moved):`);
for (const line of moves) console.log(`  ${line}`);
