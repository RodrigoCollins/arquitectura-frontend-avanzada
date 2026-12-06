/**
 * `npm run review -- <base>`: what the change from `<base>` to the working tree asks of its
 * reviewer. The decisions first (the files of `DECISIONS`, which an owner reviews), then the
 * guards, then the code, and how each count of `tooling/ratchet.json` moved.
 * Node runs this TypeScript as is (type stripping), so it imports with `.ts` extensions.
 */
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { GUARDS } from './guards.ts';
import { DECISIONS, ratchetMoves, reviewMap } from './review-map.ts';

const repo = join(import.meta.dirname, '..');
const base = process.argv[2] ?? 'origin/main';
const git = (...args: string[]) =>
  execFileSync('git', args, { cwd: repo, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] });
const changed = git('diff', '--name-only', base)
  .split('\n')
  .filter((file) => file !== '');
const map = reviewMap(changed, { decisions: DECISIONS, guards: Object.keys(GUARDS) });

console.log(`${changed.length} files changed since ${base}.`);
console.log(`\nDecisions (${map.decisions.length}): read these first; the owner reviews them.`);
for (const line of map.decisions) console.log(`  ${line}`);
console.log(`\nGuards (${map.guards.length}): a guard that changes with the code it guards.`);
for (const line of map.guards) console.log(`  ${line}`);
console.log(`\nCode (${map.code.length}): what the guards and the tests check.`);

const read = (text: string): Record<string, number> => JSON.parse(text);
let before: Record<string, number> = {};
try {
  before = read(git('show', `${base}:tooling/ratchet.json`));
} catch {
  // No ratchet at the base: every count is new.
}
const moves = ratchetMoves(
  before,
  read(readFileSync(join(repo, 'tooling', 'ratchet.json'), 'utf8')),
);
console.log(`\nRatchet (${moves.length} moved):`);
for (const line of moves) console.log(`  ${line}`);
