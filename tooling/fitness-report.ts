/**
 * `npm run fitness`: every migration in flight, with its count, the most the ratchet allows, its
 * decision record, its exit, and each use of the old path that is left, file and line.
 * Node runs this TypeScript as is (type stripping), so it imports with `.ts` extensions.
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { METRICS } from './fitness.ts';

const repo = join(import.meta.dirname, '..');
const ratchet: Record<string, number> = JSON.parse(
  readFileSync(join(repo, 'tooling', 'ratchet.json'), 'utf8'),
);
for (const metric of METRICS) {
  const uses = metric.uses(repo);
  console.log(
    `${metric.id}  ${uses.length} left (ratchet ${ratchet[metric.id] ?? 'missing'})  ${metric.adr}`,
  );
  console.log(`  ${metric.what}`);
  console.log(`  exit: ${metric.exit}`);
  for (const { file, line, detail } of uses) console.log(`  ${file}:${line}  ${detail}`);
}
