import { join } from 'node:path';
import { familyOf } from '../cache/tags.ts';
import { PERFORMANCE_BUDGETS } from './budgets.ts';
import { type BuiltRoute, readBuiltRoute, shellFindings } from './built-shell.ts';

/**
 * The performance budgets of each route, on what `next build` produced: the static HTML, the
 * JavaScript and CSS it loads (framework included), the Suspense boundaries it leaves waiting,
 * and the cache tags of the route, each of a declared family. Run it after the build:
 * `npm run check:shell` (the last step of `npm run verify`).
 */
const nextDir = join(import.meta.dirname, '..', '..', '.next');
const kib = (bytes: number) => `${(bytes / 1024).toFixed(1)} KiB`;

console.log('next build output per route: HTML, first-load JavaScript (framework included), CSS');
const findings: string[] = [];
for (const [route, budget] of Object.entries(PERFORMANCE_BUDGETS)) {
  let built: BuiltRoute;
  try {
    built = readBuiltRoute(nextDir, route);
  } catch (error) {
    findings.push(`${route}: no build output (${String(error)}); run npm run build first`);
    continue;
  }
  console.log(
    `${route.padEnd(6)} html ${kib(built.htmlBytes)} of ${kib(budget.htmlBytes)}, ` +
      `js ${kib(built.firstLoadJs.bytes)} of ${kib(budget.firstLoadJsBytes)} (${kib(built.firstLoadJs.gzip)} gzip), ` +
      `css ${kib(built.cssBytes)} of ${kib(budget.cssBytes)}, ` +
      `${built.pendingBoundaries} waiting boundaries, ${built.cacheTags.length} cache tags`,
  );
  findings.push(...shellFindings(built, budget, (tag) => familyOf(tag) !== null));
}
for (const finding of findings) console.error(finding);
if (findings.length > 0) process.exitCode = 1;
