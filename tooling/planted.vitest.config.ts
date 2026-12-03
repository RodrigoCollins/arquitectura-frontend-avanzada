import { defineConfig } from 'vitest/config';

/**
 * The child run of `tooling/planted.ts`: only the planted tests, which the root config leaves
 * out because some of their tests are meant to fail.
 */
export default defineConfig({
  test: {
    include: ['{packages,apps}/*/src/**/*.planted.test.{ts,tsx}', 'tooling/*.planted.test.ts'],
  },
});
