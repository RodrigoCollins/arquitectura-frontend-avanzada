import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/client';
import { StdioClientTransport } from '@modelcontextprotocol/client/stdio';
import { describe, expect, it } from 'vitest';

/** The server as a host starts it from `.mcp.json`: a process, spoken to over stdio. */
describe('the registry MCP server, as a process', () => {
  it('starts with `node src/bin.ts`, lists the block tools and admits a call', async () => {
    const client = new Client({ name: 'stdio-test', version: '1.0.0' });
    await client.connect(
      new StdioClientTransport({
        command: process.execPath,
        args: [fileURLToPath(new URL('./bin.ts', import.meta.url))],
        stderr: 'pipe',
      }),
    );
    try {
      const { tools } = await client.listTools();
      expect(tools.map((tool) => tool.name)).toEqual([
        'block_hero',
        'block_product-grid',
        'block_testimonial',
      ]);
      const result = await client.callTool({ name: 'block_hero', arguments: { title: 'Sale' } });
      expect(result.structuredContent).toMatchObject({ tag: 'hero@1', summary: 'Sale' });
    } finally {
      await client.close();
    }
  }, 30_000);
});
