import * as v from 'valibot';
import { describe, expect, expectTypeOf, it } from 'vitest';
import { hero } from './blocks/hero';
import { defineBlock } from './define-block';
import { createRegistry } from './registry';
import { toToolDefinitions } from './tool-definition';
import type { ResolvedBlock } from './types';

/** The same registry with a second Standard Schema library: nothing in it names zod. */
const bannerV1 = defineBlock({
  type: 'banner',
  version: 1,
  schema: v.object({ text: v.pipe(v.string(), v.minLength(1)) }),
});
const banner = defineBlock({
  type: 'banner',
  version: 2,
  schema: v.object({
    text: v.pipe(v.string(), v.minLength(1)),
    tone: v.picklist(['info', 'warning']),
  }),
  migrate: { from: bannerV1, up: (previous) => ({ text: previous.text, tone: 'info' as const }) },
  component: (props) => `${props.tone}: ${props.text}`,
});

const registry = createRegistry([banner, hero]);

describe('a valibot block', () => {
  it('validates, migrates and falls back like a zod block', async () => {
    await expect(
      registry.resolveBlock({ type: 'banner', version: 1, props: { text: 'Closed Monday' } }),
    ).resolves.toEqual({
      ok: true,
      value: { type: 'banner', version: 2, props: { text: 'Closed Monday', tone: 'info' } },
      migratedFrom: 1,
    });
    await expect(
      registry.resolveBlock({ type: 'banner', version: 2, props: { text: 'x', tone: 'loud' } }),
    ).resolves.toMatchObject({ ok: false, error: { reason: { kind: 'invalid-props' } } });
  });

  it('infers its props from the valibot schema, mixed with zod blocks', () => {
    type Banner = Extract<ResolvedBlock<typeof registry>, { type: 'banner' }>;
    expectTypeOf<Banner['props']>().toEqualTypeOf<{ text: string; tone: 'info' | 'warning' }>();
  });

  it('is skipped from the tool catalog, with the reason, because plain valibot has no JSON Schema', () => {
    const catalog = toToolDefinitions(registry);
    expect(catalog.tools.map((tool) => tool.name)).toEqual(['block_hero']);
    expect(catalog.skipped).toEqual([{ type: 'banner', reason: { kind: 'no-json-schema' } }]);
  });
});
