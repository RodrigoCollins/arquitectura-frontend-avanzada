import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseAdr } from '../../../tooling/adr';
import { budgetsOf, ledgerFindings } from '../../../tooling/budget-ledger';
import { slackFindings } from '../../../tooling/budget-ratchet';
import { bundleClient, islandsOf, urlsIn } from '../../../tooling/route-bundle';
import { appRoutes, routeGraph } from '../../../tooling/route-graph';
import { ROUTE_BUDGET_LEDGER } from './route-budgets.ledger';

/**
 * What a route may ship to the browser, in minified bytes of the app's own code (the framework is
 * outside every budget): the last line of each route in `route-budgets.ledger.ts`. A budget is a
 * decision, so a new route fails here until it has one, and a change is a line a reviewer sees,
 * with the measurement, the owner and the reason.
 */
const ROUTE_BUDGETS: Readonly<Record<string, number>> = budgetsOf(ROUTE_BUDGET_LEDGER);

/**
 * How far a budget may drift above the last budget a decision record accepted before the change
 * needs a record of its own. Each raise of `/` was reasonable, and together they doubled it.
 */
const MAX_DRIFT = 0.1;

/**
 * The most room a budget may leave above what its route ships. A budget is a ceiling chosen
 * for the code as it is; one that the code left far below lets the next 7 KB in unreviewed.
 */
const MAX_ROOM = 6_144;

/** The origins a client bundle may name. None: links come from the server, as props. */
const CLIENT_ORIGINS: readonly string[] = [];

const repo = join(import.meta.dirname, '..', '..', '..');
const ADR_DIR = join(repo, 'docs', 'adr');
// A line may cite only an accepted record that this guard holds: a record about anything else
// (the workspace layers, say) does not accept a budget.
const BUDGET_GUARD = 'apps/web/src/route-budgets.contract.test.ts';
const accepted = new Set(
  readdirSync(ADR_DIR)
    .filter((name) => name.endsWith('.md'))
    .flatMap((name) => {
      const { adr } = parseAdr(name, readFileSync(join(ADR_DIR, name), 'utf8'));
      return adr?.status === 'accepted' && adr.guards.includes(BUDGET_GUARD) ? [adr.id] : [];
    }),
);
const routes = await Promise.all(
  appRoutes(join(import.meta.dirname, 'app')).map(async ({ route, entries }) => {
    const graph = routeGraph(entries);
    return { route, graph, bundle: await bundleClient(islandsOf(graph.client), repo) };
  }),
);
const cases = routes.map((entry) => [entry.route, entry] as const);

describe('route budgets', () => {
  it('gives every route a budget', () => {
    expect(
      routes.map(({ route }) => route),
      'Forgotten: step 3 of "Adding a route". Give the route its first line in apps/web/src/route-budgets.ledger.ts',
    ).toEqual(Object.keys(ROUTE_BUDGETS).sort());
  });

  it.each(cases)('%s ships at most its budget of client code', (route, { bundle }) => {
    const budget = ROUTE_BUDGETS[route] ?? 0;
    const heaviest = bundle.modules
      .slice(0, 5)
      .map(({ file, bytes }) => `${file} (${bytes} B)`)
      .join(', ');
    expect(
      bundle.bytes,
      `${route} ships ${bundle.bytes} B of client code, over its budget of ${budget} B. Heaviest, before minifying: ${heaviest}`,
    ).toBeLessThanOrEqual(budget);
  });

  it('keeps every budget near what its route ships: a budget follows the code down', () => {
    expect(
      slackFindings(
        Object.fromEntries(routes.map(({ route, bundle }) => [route, bundle.bytes])),
        ROUTE_BUDGETS,
        MAX_ROOM,
      ),
      'Forgotten: lower the budget with a line in route-budgets.ledger.ts (AGENTS.md, "Changing a route budget")',
    ).toEqual([]);
  });

  it('records every change of a budget, and needs a decision for a drift past MAX_DRIFT', () => {
    expect(
      ledgerFindings(ROUTE_BUDGET_LEDGER, {
        maxDrift: MAX_DRIFT,
        accepted: (id) => accepted.has(id),
      }),
      'Forgotten: step 3 of "Changing a route budget"',
    ).toEqual([]);
  });

  it.each(cases)('%s imports no data file into a client module', (_, { graph }) => {
    expect(
      graph.client.filter((file) => file.endsWith('.json')).map((file) => relative(repo, file)),
      'Forgotten: data stays on the server; a Server Component reads it and passes the island the plain values it shows (AGENTS.md, "Client budgets")',
    ).toEqual([]);
  });

  it.each(cases)('%s names no other origin in its client code', (_, { bundle }) => {
    expect(
      urlsIn(bundle.code).filter(
        (url) => !CLIENT_ORIGINS.some((origin) => url.startsWith(`${origin}/`) || url === origin),
      ),
      'Forgotten: a URL in a client bundle is public and ships to every visitor; the server renders links (AGENTS.md, "Client budgets")',
    ).toEqual([]);
  });
});
