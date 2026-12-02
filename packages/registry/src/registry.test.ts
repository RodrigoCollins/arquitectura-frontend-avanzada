import type { StandardSchemaV1 } from '@standard-schema/spec';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { exampleRegistry } from './blocks';
import { hero } from './blocks/hero';
import { testimonial } from './blocks/testimonial';
import { defineBlock, FALLBACK_TYPE } from './define-block';
import { createRegistry, type FallbackBlock } from './registry';

/** A three-version chain, v1 -> v2 -> v3, to prove migrations compose. */
const priceV1 = defineBlock({
  type: 'price',
  version: 1,
  schema: z.object({ amount: z.number() }),
});
const priceV2 = defineBlock({
  type: 'price',
  version: 2,
  schema: z.object({ cents: z.number().int() }),
  migrate: { from: priceV1, up: (v1) => ({ cents: Math.round(v1.amount * 100) }) },
});
const priceV3 = defineBlock({
  type: 'price',
  version: 3,
  schema: z.object({ cents: z.number().int(), currency: z.string().length(3) }),
  migrate: { from: priceV2, up: (v2) => ({ cents: v2.cents, currency: 'USD' }) },
});

describe('createRegistry', () => {
  it('lists the latest definition of each type and every supported version', () => {
    expect(exampleRegistry.types).toEqual(['hero', 'product-grid', 'testimonial']);
    expect(exampleRegistry.versionsOf('testimonial')).toEqual([1, 2]);
    expect(exampleRegistry.versionsOf('nope')).toEqual([]);
    expect(exampleRegistry.has('hero')).toBe(true);
    expect(exampleRegistry.has('nope')).toBe(false);
  });

  it('rejects a type registered twice (only the latest version is registered)', () => {
    expect(() => createRegistry([testimonial, testimonial])).toThrowError(
      expect.objectContaining({ name: 'RegistryDefinitionError', code: 'DUPLICATE_TYPE' }),
    );
  });
});

describe('resolveBlock', () => {
  it('validates a latest-version block and returns its output props', async () => {
    const result = await exampleRegistry.resolveBlock({
      type: 'product-grid',
      version: 1,
      props: { productIds: ['SKU-1'] },
    });
    expect(result).toEqual({
      ok: true,
      value: { type: 'product-grid', version: 1, props: { columns: 3, productIds: ['SKU-1'] } },
      migratedFrom: null,
    });
  });

  it('migrates an old version to the latest one', async () => {
    const result = await exampleRegistry.resolveBlock({
      type: 'testimonial',
      version: 1,
      props: { quote: 'Fast.', author: 'Ada' },
    });
    expect(result).toEqual({
      ok: true,
      value: {
        type: 'testimonial',
        version: 2,
        props: { quote: 'Fast.', author: { name: 'Ada' } },
      },
      migratedFrom: 1,
    });
  });

  it('chains migrations v1 -> v2 -> v3, and v2 -> v3', async () => {
    const registry = createRegistry([priceV3]);
    expect(registry.versionsOf('price')).toEqual([1, 2, 3]);
    await expect(
      registry.resolveBlock({ type: 'price', version: 1, props: { amount: 12.5 } }),
    ).resolves.toEqual({
      ok: true,
      value: { type: 'price', version: 3, props: { cents: 1250, currency: 'USD' } },
      migratedFrom: 1,
    });
    await expect(
      registry.resolveBlock({ type: 'price', version: 2, props: { cents: 7 } }),
    ).resolves.toMatchObject({ ok: true, value: { props: { cents: 7, currency: 'USD' } } });
  });

  it('awaits a schema whose validate returns a promise', async () => {
    const asyncSchema: StandardSchemaV1<{ id: string }> = {
      '~standard': {
        version: 1,
        vendor: 'test',
        validate: async (value) =>
          typeof value === 'object' &&
          value !== null &&
          'id' in value &&
          typeof value.id === 'string'
            ? { value: { id: value.id } }
            : { issues: [{ message: 'id required', path: [{ key: 'id' }] }] },
      },
    };
    const registry = createRegistry([
      defineBlock({ type: 'remote', version: 1, schema: asyncSchema }),
    ]);
    await expect(
      registry.resolveBlock({ type: 'remote', version: 1, props: { id: 'a' } }),
    ).resolves.toMatchObject({ ok: true, value: { props: { id: 'a' } } });
    await expect(
      registry.resolveBlock({ type: 'remote', version: 1, props: {} }),
    ).resolves.toMatchObject({
      ok: false,
      error: {
        reason: { kind: 'invalid-props', issues: [{ message: 'id required', path: ['id'] }] },
      },
    });
  });

  describe('falls back, keeping the raw input and the reason', () => {
    it.each([
      [null, { kind: 'malformed', detail: 'not an object' }],
      [[], { kind: 'malformed', detail: 'not an object' }],
      [{ version: 1 }, { kind: 'malformed', detail: '"type" is not a string' }],
      [
        { type: 'hero', version: '1' },
        { kind: 'malformed', detail: '"version" is not an integer' },
      ],
      [
        { type: 'carousel', version: 1, props: {} },
        { kind: 'unknown-type', type: 'carousel' },
      ],
      [
        { type: 'testimonial', version: 3, props: {} },
        { kind: 'unsupported-version', type: 'testimonial', version: 3, supported: [1, 2] },
      ],
    ])('%j', async (raw, reason) => {
      await expect(exampleRegistry.resolveBlock(raw)).resolves.toEqual({
        ok: false,
        error: { type: FALLBACK_TYPE, reason, raw },
      });
    });

    it('invalid props, with the schema issues and their paths', async () => {
      const result = await exampleRegistry.resolveBlock({
        type: 'hero',
        version: 1,
        props: { title: '' },
      });
      expect(result.ok).toBe(false);
      if (result.ok) return;
      expect(result.error.reason).toMatchObject({
        kind: 'invalid-props',
        type: 'hero',
        version: 1,
      });
      expect(result.error.reason).toHaveProperty('issues.0.path', ['title']);
    });

    it('a migration whose output fails the next schema', async () => {
      const registry = createRegistry([priceV3]);
      const result = await registry.resolveBlock({
        type: 'price',
        version: 1,
        props: { amount: Number.MAX_VALUE },
      });
      expect(result).toMatchObject({
        ok: false,
        error: { reason: { kind: 'migration-failed', type: 'price', from: 1, to: 2 } },
      });
    });

    it('a migration that throws', async () => {
      const v2 = defineBlock({
        type: 'price',
        version: 2,
        schema: z.object({ cents: z.number() }),
        migrate: {
          from: priceV1,
          up: () => {
            throw new Error('boom');
          },
        },
      });
      await expect(
        createRegistry([v2]).resolveBlock({ type: 'price', version: 1, props: { amount: 1 } }),
      ).resolves.toMatchObject({
        ok: false,
        error: { reason: { kind: 'threw', stage: 'migrate', version: 1, message: 'boom' } },
      });
    });

    it('a next-version schema that throws: the validate stage of that version, not migrate', async () => {
      const v2 = defineBlock({
        type: 'price',
        version: 2,
        schema: {
          '~standard': {
            version: 1,
            vendor: 'test',
            validate: () => {
              throw new Error('v2 library bug');
            },
          },
        } satisfies StandardSchemaV1<{ cents: number }>,
        migrate: { from: priceV1, up: (v1) => ({ cents: v1.amount * 100 }) },
      });
      await expect(
        createRegistry([v2]).resolveBlock({ type: 'price', version: 1, props: { amount: 1 } }),
      ).resolves.toMatchObject({
        ok: false,
        error: {
          reason: { kind: 'threw', stage: 'validate', version: 2, message: 'v2 library bug' },
        },
      });
    });

    it('a schema whose validate throws', async () => {
      const throwing: StandardSchemaV1 = {
        '~standard': {
          version: 1,
          vendor: 'test',
          validate: () => {
            throw new Error('library bug');
          },
        },
      };
      const registry = createRegistry([
        defineBlock({ type: 'broken', version: 1, schema: throwing }),
      ]);
      await expect(
        registry.resolveBlock({ type: 'broken', version: 1, props: {} }),
      ).resolves.toMatchObject({
        ok: false,
        error: { reason: { kind: 'threw', stage: 'validate', message: 'library bug' } },
      });
    });
  });

  describe('treats input whose reads throw as data, never rejecting', () => {
    /** A block whose `key` is a getter that throws `thrown`; the other fields are valid. */
    const throwingOn = (key: 'type' | 'version' | 'props', thrown: unknown) =>
      Object.defineProperty({ type: 'hero', version: 1, props: { title: 'Sale' } }, key, {
        enumerable: true,
        get() {
          throw thrown;
        },
      });

    it.each([
      ['type', { kind: 'malformed', detail: 'reading "type" threw: getter' }],
      ['version', { kind: 'malformed', detail: 'reading "version" threw: getter' }],
      ['props', { kind: 'threw', type: 'hero', version: 1, stage: 'read', message: 'getter' }],
    ] as const)('a throwing "%s" getter', async (key, reason) => {
      const raw = throwingOn(key, new Error('getter'));
      await expect(exampleRegistry.resolveBlock(raw)).resolves.toEqual({
        ok: false,
        error: { type: FALLBACK_TYPE, reason, raw },
      });
    });

    it('a thrown value that cannot be turned into a string', async () => {
      const unprintable = {
        toString() {
          throw new Error('no string');
        },
      };
      await expect(
        exampleRegistry.resolveBlock(throwingOn('props', unprintable)),
      ).resolves.toMatchObject({
        ok: false,
        error: { reason: { kind: 'threw', stage: 'read', message: 'unprintable thrown value' } },
      });
    });

    it('a revoked proxy', async () => {
      const { proxy, revoke } = Proxy.revocable({}, {});
      revoke();
      await expect(exampleRegistry.resolveBlock(proxy)).resolves.toMatchObject({
        ok: false,
        error: { reason: { kind: 'malformed', detail: 'not an object' } },
      });
    });
  });

  it('reports every fallback to onFallback, and survives a throwing hook', async () => {
    const seen: FallbackBlock[] = [];
    const audited = createRegistry([hero], { onFallback: (fallback) => seen.push(fallback) });
    await audited.resolveBlock({ type: 'carousel', version: 1 });
    await audited.resolveBlock({ type: 'hero', version: 1, props: { title: 'Ok' } });
    expect(seen.map((fallback) => fallback.reason.kind)).toEqual(['unknown-type']);

    const hook = vi.fn(() => {
      throw new Error('logger down');
    });
    const fragile = createRegistry([hero], { onFallback: hook });
    await expect(fragile.resolveBlock({ type: 'carousel', version: 1 })).resolves.toMatchObject({
      ok: false,
    });
    expect(hook).toHaveBeenCalledOnce();
  });
});

describe('resolvePage', () => {
  it('resolves every block in order, a fallback in place of each bad one', async () => {
    const result = await exampleRegistry.resolvePage({
      blocks: [
        { type: 'hero', version: 1, props: { title: 'Sale' } },
        { type: 'carousel', version: 1, props: {} },
        { type: 'testimonial', version: 1, props: { quote: 'Great.', author: 'Lin' } },
      ],
    });
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.value.blocks.map((block) => block.type)).toEqual([
      'hero',
      FALLBACK_TYPE,
      'testimonial',
    ]);
    expect(result.value.fallbacks).toHaveLength(1);
  });

  it.each([null, {}, { blocks: 'x' }])('fails on a malformed page %j', async (raw) => {
    await expect(exampleRegistry.resolvePage(raw)).resolves.toEqual({
      ok: false,
      error: { kind: 'malformed-page', detail: '"blocks" is not an array' },
    });
  });

  it('fails, without rejecting, when reading "blocks" or one of its items throws', async () => {
    const getterPage = {
      get blocks() {
        throw new Error('getter');
      },
    };
    const itemPage = {
      blocks: Object.defineProperty([{ type: 'hero', version: 1, props: { title: 'A' } }], 0, {
        get() {
          throw new Error('item');
        },
      }),
    };
    await expect(exampleRegistry.resolvePage(getterPage)).resolves.toEqual({
      ok: false,
      error: { kind: 'malformed-page', detail: 'reading "blocks" threw: getter' },
    });
    await expect(exampleRegistry.resolvePage(itemPage)).resolves.toEqual({
      ok: false,
      error: { kind: 'malformed-page', detail: 'reading "blocks" threw: item' },
    });
  });

  it('ignores an own "map" on the blocks array: it copies the items itself', async () => {
    const blocks = Object.assign([{ type: 'hero', version: 1, props: { title: 'A' } }], {
      map() {
        throw new Error('own map');
      },
    });
    await expect(exampleRegistry.resolvePage({ blocks })).resolves.toMatchObject({
      ok: true,
      value: { fallbacks: [] },
    });
  });
});
