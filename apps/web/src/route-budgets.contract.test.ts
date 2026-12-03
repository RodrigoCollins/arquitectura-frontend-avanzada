import { join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';
import { slackFindings } from '../../../tooling/budget-ratchet';
import { bundleClient, islandsOf, urlsIn } from '../../../tooling/route-bundle';
import { appRoutes, routeGraph } from '../../../tooling/route-graph';

/**
 * Pinned on purpose: what a route may ship to the browser, in minified bytes of the app's own
 * code (the framework is outside every budget). A budget is a decision, so a new route fails
 * here until it has one, and raising one is a change a reviewer sees.
 */
const ROUTE_BUDGETS: Readonly<Record<string, number>> = {
  // 16 KiB until chapter 10. The workspace URL (the codec, its versions and the address-bar
  // adapters) adds about 9 KB on each route: 20 KiB, with room for one more version.
  // 28 KiB from chapter 11: the cart sync (the engine and its browser root, in the root layout)
  // adds about 5.4 KB on each route, / from 19,156 B to 24,529 B; about 4 KB of room is left.
  // 32 KiB from chapter 15: the browser's tracer, its beacon and the traced push add about 6 KB
  // on each route, / from 24,529 B to 30,789 B. The OpenTelemetry browser SDK would add 48 KB.
  '/': 32_768,
  '/care': 32_768,
  // The checkout: no workspace URL, no plugins; the cart sync and its island. 20 KiB in
  // chapter 11; 17 KiB from chapter 13, when the ratchet found 7,012 B of room: it ships 13,468 B.
  // 20 KiB again from chapter 15: the tracer adds about 6 KB here too, to 19,482 B.
  '/cart': 20_480,
};

/**
 * The most room a budget may leave above what its route ships. A budget is a ceiling chosen
 * for the code as it is; one that the code left far below lets the next 7 KB in unreviewed.
 */
const MAX_ROOM = 6_144;

/** The origins a client bundle may name. None: links come from the server, as props. */
const CLIENT_ORIGINS: readonly string[] = [];

const repo = join(import.meta.dirname, '..', '..', '..');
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
      'Forgotten: step 3 of "Adding a route". Give the route a budget in ROUTE_BUDGETS of apps/web/src/route-budgets.contract.test.ts',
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
      'Forgotten: lower the budget in ROUTE_BUDGETS, in its own commit (AGENTS.md, "Client budgets")',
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
