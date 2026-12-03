import { fileURLToPath } from 'node:url';
import { runnerImport } from 'vite';

// The workspace packages are TypeScript with extensionless imports, which Node alone does not
// load: Vite's module runner does, as Vitest does. Silent, because stdout is the MCP channel.
const { module } = await runnerImport<typeof import('./main')>(
  fileURLToPath(new URL('./main.ts', import.meta.url)),
  { logLevel: 'silent' },
);
await module.start();
