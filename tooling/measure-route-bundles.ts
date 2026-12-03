import { join } from 'node:path';
import { VERSION } from 'rolldown';
import { bundleClient, islandsOf } from './route-bundle.ts';
import { appRoutes, routeGraph } from './route-graph.ts';

/**
 * What each route of the web app ships to the browser: the app's own client code, bundled and
 * minified for production by Rolldown, framework excluded. The route budgets contract
 * (`apps/web/src/route-budgets.contract.test.ts`) holds the same numbers to their budgets; this
 * prints them. Run it with `npm run measure:routes`.
 */
const repo = join(import.meta.dirname, '..');

console.log(`rolldown ${VERSION}, client code per route, minified for production, no framework`);
for (const { route, entries } of appRoutes(join(repo, 'apps', 'web', 'src', 'app'))) {
  const graph = routeGraph(entries);
  const bundle = await bundleClient(islandsOf(graph.client), repo);
  console.log(
    `${route.padEnd(6)} ${bundle.bytes} B, ${bundle.gzipBytes} B gzip, ` +
      `${graph.client.length} modules in the graph, ${bundle.modules.length} in the bundle`,
  );
  for (const { file, bytes } of bundle.modules.slice(0, 3)) {
    console.log(`       ${String(bytes).padStart(5)} B before minifying  ${file}`);
  }
}
