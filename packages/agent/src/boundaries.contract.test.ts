import { coreBoundaryContract } from '../../../tooling/core-boundary-contract';

/**
 * The agent core runs wherever the app calls a model: a server function, a script, an MCP server.
 * It imports nothing outside itself, not even a provider SDK, and names no global that only one
 * runtime has: the model, the clock and the tools come in as arguments.
 */
coreBoundaryContract(
  {
    name: 'the agent core',
    srcDir: import.meta.dirname,
    why: 'the agent core imports nothing outside itself, not even a provider SDK; the model comes in as an argument',
    runtimeFree: true,
  },
  ['agent.ts', 'budget.ts', 'prompt.ts'],
);
