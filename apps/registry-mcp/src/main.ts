import { exampleRegistry } from '@afa/registry/blocks';
import { StdioServerTransport } from '@modelcontextprotocol/server/stdio';
import { createRegistryServer } from './server';

/** The composition root: the example registry, served over stdio to the host that started it. */
export async function start(): Promise<void> {
  await createRegistryServer(exampleRegistry).connect(new StdioServerTransport());
}
