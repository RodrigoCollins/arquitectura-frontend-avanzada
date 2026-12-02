import { fileURLToPath } from 'node:url';
import { defineConfig } from 'vitest/config';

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
    typecheck: {
      enabled: true,
      include: ['packages/*/src/**/*.test-d.ts'],
      tsconfig: './tsconfig.json',
    },
  },
});
