/**
 * Mutation testing of the guards: Stryker changes the code of each check (a `===` into `!==`, a
 * condition into `true`, a string into "") and runs its tests. A mutant the tests do not kill is
 * a way to break the guard that nothing would notice. Run with `npm run mutation`; not in verify.
 *
 * @type {import('@stryker-mutator/api/core').PartialStrykerOptions}
 */
export default {
  testRunner: 'vitest',
  plugins: ['@stryker-mutator/vitest-runner'],
  vitest: { configFile: 'vitest.config.ts', related: true },
  coverageAnalysis: 'perTest',
  mutate: [
    'tooling/core-boundary.ts',
    'tooling/workspace-graph.ts',
    'tooling/guard-inventory.ts',
    'tooling/budget-ratchet.ts',
    'tooling/ratchet.ts',
    'tooling/budget-ledger.ts',
    'tooling/adr.ts',
    'tooling/review-map.ts',
    'packages/registry/src/testing/consumer-pact.contract.ts',
  ],
  // Stryker rewrites the tsconfig it finds with ts.parseConfigFileTextToJson, which TypeScript 7
  // no longer ships (no JavaScript compiler API). Naming a file that does not exist skips it; the
  // tests run as JavaScript under Vitest and do not need it.
  tsconfigFile: 'no-tsconfig-for-stryker.json',
  // Stryker adds `// @ts-nocheck` to the files this pattern names: the folders it mutates, not the
  // default (any file under a src/ folder), which shifts the lines of the planted fixtures.
  disableTypeChecks: '{tooling,packages/registry/src/testing}/*.ts',
  reporters: ['clear-text', 'progress'],
  thresholds: { high: 90, low: 80, break: 80 },
  concurrency: 4,
};
