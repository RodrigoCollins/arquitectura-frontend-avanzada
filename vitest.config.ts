import { fileURLToPath } from 'node:url';
import { configDefaults, defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      // `server-only` throws outside a react-server bundle by design; under Vitest the server
      // modules are plain modules, so it resolves to an empty one. The boundary contract test
      // checks statically that no client module reaches it.
      'server-only': fileURLToPath(new URL('./tooling/server-only-stub.ts', import.meta.url)),
    },
  },
  test: {
    include: ['{packages,apps}/*/src/**/*.test.{ts,tsx}', 'tooling/*.test.ts'],
    // A planted test runs a contract suite against a bug planted on purpose: some of its tests
    // are meant to fail. `tooling/planted.test.ts` runs them in a child Vitest.
    exclude: [...configDefaults.exclude, '**/*.planted.test.{ts,tsx}'],
    typecheck: {
      enabled: true,
      include: ['packages/*/src/**/*.test-d.ts'],
      tsconfig: './tsconfig.json',
    },
  },
});
