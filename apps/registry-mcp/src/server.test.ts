import {
  type AnyBlockDefinition,
  createRegistry,
  defineBlock,
  type Registry,
  toToolDefinitions,
} from '@afa/registry';
import { exampleRegistry } from '@afa/registry/blocks';
import { heroSchema } from '@afa/registry/blocks/hero';
import { Client } from '@modelcontextprotocol/client';
import { RESOURCE_MIME_TYPE } from '@modelcontextprotocol/ext-apps/app-bridge';
import { InMemoryTransport } from '@modelcontextprotocol/server';
import { afterEach, describe, expect, it } from 'vitest';
import { CATALOG_URI, createRegistryServer, PREVIEW_URI } from './server';

let close: (() => Promise<void>) | null = null;
afterEach(async () => {
  await close?.();
  close = null;
});

async function connected(registry: Registry<AnyBlockDefinition> = exampleRegistry) {
  const server = createRegistryServer(registry);
  const [clientSide, serverSide] = InMemoryTransport.createLinkedPair();
  const client = new Client({ name: 'test-host', version: '1.0.0' });
  await server.connect(serverSide);
  await client.connect(clientSide);
  close = async () => {
    await client.close();
    await server.close();
  };
  return client;
}

const textOf = (result: { content?: unknown }) =>
  ((result.content as { type: string; text?: string }[] | undefined) ?? [])
    .map((part) => part.text ?? '')
    .join('');

describe('the registry as an MCP server', () => {
  it('offers each block as a tool, with the very schema the registry exports for any model', async () => {
    const client = await connected();
    const { tools } = await client.listTools();
    const exported = toToolDefinitions(exampleRegistry).tools;
    expect(tools.map((tool) => tool.name)).toEqual(exported.map((tool) => tool.name));
    for (const tool of tools) {
      const same = exported.find((candidate) => candidate.name === tool.name);
      expect(tool.description).toBe(same?.description);
      expect(tool.inputSchema).toMatchObject(same?.inputSchema ?? {});
      expect(tool._meta).toMatchObject({ ui: { resourceUri: PREVIEW_URI } });
    }
  });

  it('publishes the catalog as a resource: types, versions and descriptions', async () => {
    const client = await connected();
    const { contents } = await client.readResource({ uri: CATALOG_URI });
    expect(contents[0]?.mimeType).toBe('application/json');
    const catalog = JSON.parse(String((contents[0] as { text: string }).text));
    expect(catalog).toMatchObject({
      blocks: [
        { type: 'hero', version: 1, versions: [1], tool: 'block_hero' },
        { type: 'product-grid', version: 1, versions: [1], tool: 'block_product-grid' },
        { type: 'testimonial', version: 2, versions: [1, 2], tool: 'block_testimonial' },
      ],
      skipped: [],
    });
  });

  it('serves the preview as an MCP App: a ui:// HTML template that holds no data', async () => {
    const client = await connected();
    const { contents } = await client.readResource({ uri: PREVIEW_URI });
    const html = String((contents[0] as { text: string }).text);
    expect(contents[0]?.mimeType).toBe(RESOURCE_MIME_TYPE);
    expect(html.startsWith('<!doctype html>')).toBe(true);
    expect(html).not.toMatch(/innerHTML|outerHTML|insertAdjacentHTML|document\.write|eval\(/);
  });

  it('admits a block call through the registry and answers the validated block', async () => {
    const client = await connected();
    const result = await client.callTool({
      name: 'block_testimonial',
      arguments: { quote: 'Great mugs', author: { name: 'Ana' }, isAdmin: true },
    });
    expect(result.isError).toBeFalsy();
    expect(result.structuredContent).toEqual({
      block: {
        type: 'testimonial',
        version: 2,
        props: { quote: 'Great mugs', author: { name: 'Ana' } },
      },
      tag: 'testimonial@2',
      summary: '"Great mugs" (Ana)',
    });
  });

  it('shows the summary the definition declares, as the text of the preview', async () => {
    const note = defineBlock({
      type: 'note',
      version: 1,
      schema: heroSchema,
      description: 'A short note.',
      summary: (props) => `Note: ${props.title}`,
    });
    const client = await connected(createRegistry([note]));
    const result = await client.callTool({ name: 'block_note', arguments: { title: 'Hi' } });
    expect(result.structuredContent).toMatchObject({ tag: 'note@1', summary: 'Note: Hi' });
  });

  it('shows the type when a summary throws: the preview never fails the call', async () => {
    const note = defineBlock({
      type: 'note',
      version: 1,
      schema: heroSchema,
      description: 'A short note.',
      summary: () => {
        throw new Error('broken');
      },
    });
    const client = await connected(createRegistry([note]));
    const result = await client.callTool({ name: 'block_note', arguments: { title: 'Hi' } });
    expect(result.structuredContent).toMatchObject({ tag: 'note@1', summary: 'note' });
  });

  it('refuses invalid props with the field paths, never the input', async () => {
    const client = await connected();
    const result = await client.callTool({
      name: 'block_hero',
      arguments: { title: 'Sale', cta: { label: 'Go', href: 'javascript:alert(1)' } },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('javascript:');
  });

  it('refuses input over the registry limits before the schema sees it', async () => {
    const client = await connected();
    const result = await client.callTool({
      name: 'block_testimonial',
      arguments: { quote: 'x'.repeat(20_000), author: { name: 'Ana' } },
    });
    expect(result.isError).toBe(true);
    expect(textOf(result)).not.toContain('xxxxxxxxxx');
  });

  it('knows no tool the registry does not offer', async () => {
    const client = await connected();
    const result = await client.callTool({ name: 'block_admin_panel', arguments: {} }).then(
      (answer) => ({ isError: answer.isError === true }),
      () => ({ isError: true }),
    );
    expect(result.isError).toBe(true);
  });
});
