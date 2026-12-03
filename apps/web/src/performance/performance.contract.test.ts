import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { appRoutes } from '../../../../tooling/route-graph';
import { segmentConfigOf } from '../../../../tooling/segment-config';
import { LIFE_PROFILES, placementOf } from '../cache/life';
import { appRegistry } from '../page-builder/registry';
import { PERFORMANCE_BUDGETS } from './budgets';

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

  it.each(routes)('$route exports the static level its budget declares', ({ route, entries }) => {
    const page = entries.at(-1) ?? '';
    expect(
      segmentConfigOf(readFileSync(page, 'utf8'), page)['ensureStatic'],
      'Forgotten: step 4 of "Adding a route". Export ensureStatic from the page, as its budget says: next build then fails when the route stops being static',
    ).toBe(budgets[route]?.ensureStatic);
  });

  it('gives every block with a loader a life the App Shell keeps', () => {
    expect(
      appRegistry.definitions.flatMap(({ type, version, cache }) =>
        cache === undefined || placementOf(LIFE_PROFILES[cache.life]) === 'shell'
          ? []
          : [`${type}@${version}: ${cache.life}`],
      ),
      'The CMS can place any block on any page after the build, and every page must stay static: a life that leaves the shell (seconds) would make the page render on each request (AGENTS.md, "Performance budgets")',
    ).toEqual([]);
  });
});
