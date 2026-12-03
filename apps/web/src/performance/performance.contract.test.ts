import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appRoutes } from '../../../../tooling/route-graph';
import { segmentConfigOf } from '../../../../tooling/segment-config';
import { LIFE_PROFILES, placementOf } from '../cache/life';
import { appRegistry } from '../page-builder/registry';
import { PERFORMANCE_BUDGETS } from './budgets';

/** From no requirement to the whole route static (`ensureStatic` reference). */
const STRICTNESS = ['false', 'auto', 'shell', 'prefetch', 'navigation'];

const routes = appRoutes(join(import.meta.dirname, '..', 'app'));
const budgets: Readonly<
  Record<string, (typeof PERFORMANCE_BUDGETS)[keyof typeof PERFORMANCE_BUDGETS]>
> = PERFORMANCE_BUDGETS;

describe('performance contract', () => {
  it('gives every route a performance budget', () => {
    expect(
      routes.map(({ route }) => route),
      'Forgotten: step 4 of "Adding a route". Give the route a row in PERFORMANCE_BUDGETS of apps/web/src/performance/budgets.ts',
    ).toEqual(Object.keys(PERFORMANCE_BUDGETS).sort());
  });

  it.each(routes)('$route gets the static level its budget declares', ({ route, entries }) => {
    // A level may be set on a layout or on the page; the route gets the strictest one.
    const levels = entries
      .map((entry) => segmentConfigOf(readFileSync(entry, 'utf8'), entry)['ensureStatic'])
      .filter((level) => level !== undefined);
    const strictest = levels.reduce<unknown>(
      (current, level) =>
        STRICTNESS.indexOf(String(level)) > STRICTNESS.indexOf(String(current)) ? level : current,
      false,
    );
    expect(
      strictest,
      'Forgotten: step 4 of "Adding a route". Export ensureStatic from the page (or a layout above it), as its budget says: next build then fails when the route stops being static',
    ).toBe(budgets[route]?.ensureStatic);
  });

  it('gives every block with a loader a life the App Shell keeps', () => {
    expect(
      appRegistry.definitions.flatMap(({ type, version, cache }) =>
        cache === undefined || placementOf(LIFE_PROFILES[cache.life]) === 'shell'
          ? []
          : [`${type}@${version}: ${cache.life}`],
      ),
      'The CMS can place any block on any page after the build, and every page must stay static: a life that leaves the App Shell is not in what a link prefetches, and seconds makes the page render on each request (AGENTS.md, "Performance budgets")',
    ).toEqual([]);
  });
});
