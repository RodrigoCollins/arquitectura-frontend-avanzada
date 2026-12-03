import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

/**
 * `.mcp.json` is how a coding agent in this repository finds the registry: the same server the
 * stdio test starts. A path that moves without it leaves every agent without the catalog.
 */
const root = join(import.meta.dirname, '../../..');
const config = JSON.parse(readFileSync(join(root, '.mcp.json'), 'utf8')) as {
  mcpServers: Record<string, { type: string; command: string; args: string[] }>;
};

describe('.mcp.json', () => {
  it('starts the registry server with node, from a file that exists', () => {
    const server = config.mcpServers['afa-registry'];
    expect(server).toMatchObject({ type: 'stdio', command: 'node' });
    const [entry] = server?.args ?? [];
    expect(entry, 'Forgotten: point .mcp.json at the registry server entry').toBe(
      'apps/registry-mcp/src/bin.ts',
    );
    expect(existsSync(join(root, entry ?? ''))).toBe(true);
  });

  it('names no secret: a server that needs a key reads it from the environment', () => {
    expect(JSON.stringify(config)).not.toMatch(/key|token|secret|password/i);
  });
});
