import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { exampleRegistry } from './blocks';
import { defineBlock } from './define-block';
import { createRegistry } from './registry';
import { toolCallToBlock, toToolDefinitions } from './tool-definition';

describe('toToolDefinitions', () => {
  it('exports every registered example block as a tool, from its own schema', () => {
    const catalog = toToolDefinitions(exampleRegistry);
    expect(catalog.skipped).toEqual([]);
    expect(catalog.tools.map((tool) => tool.name)).toEqual(
      exampleRegistry.types.map((type) => `block_${type}`),
    );
    for (const tool of catalog.tools) {
      expect(tool.name).toMatch(/^[a-zA-Z0-9_-]{1,64}$/);
      expect(tool.description.length).toBeGreaterThan(0);
      expect(tool.inputSchema).toMatchObject({ type: 'object' });
    }
  });

  it('exports the INPUT schema: a defaulted field is optional for the model', () => {
    const grid = toToolDefinitions(exampleRegistry).tools.find(
      (tool) => tool.name === 'block_product-grid',
    );
    expect(grid?.inputSchema).toMatchObject({
      $schema: 'https://json-schema.org/draft/2020-12/schema',
      required: ['productIds'],
      properties: { columns: { default: 3 } },
    });
  });

  it('exports only the latest version of a migrated block', () => {
    const tool = toToolDefinitions(exampleRegistry).tools.find(
      (candidate) => candidate.name === 'block_testimonial',
    );
    expect(tool?.inputSchema).toHaveProperty('properties.author.type', 'object');
  });

  it('honours the requested JSON Schema target', () => {
    const [tool] = toToolDefinitions(exampleRegistry, { target: 'draft-07' }).tools;
    expect(tool?.inputSchema).toHaveProperty('$schema', 'http://json-schema.org/draft-07/schema#');
  });

  it('skips, with the reason, a schema the library cannot express in JSON Schema (a Date)', () => {
    const event = defineBlock({
      type: 'event',
      version: 1,
      schema: z.object({ publishedAt: z.date() }),
    });
    const catalog = toToolDefinitions(createRegistry([event]));
    expect(catalog.tools).toEqual([]);
    expect(catalog.skipped).toEqual([
      { type: 'event', reason: { kind: 'conversion-failed', message: expect.any(String) } },
    ]);
  });
});

describe('toolCallToBlock', () => {
  it('turns a tool call into a raw latest-version block that resolveBlock validates', async () => {
    const raw = toolCallToBlock(exampleRegistry, {
      name: 'block_testimonial',
      input: { quote: 'Works.', author: { name: 'Kim' } },
    });
    expect(raw).toEqual({
      type: 'testimonial',
      version: 2,
      props: { quote: 'Works.', author: { name: 'Kim' } },
    });
    await expect(exampleRegistry.resolveBlock(raw)).resolves.toMatchObject({ ok: true });
  });

  it('returns null for a tool the registry does not offer (an invented block)', () => {
    expect(toolCallToBlock(exampleRegistry, { name: 'block_carousel', input: {} })).toBeNull();
  });
});
