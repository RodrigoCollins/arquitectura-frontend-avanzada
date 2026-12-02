import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type AnyBlockDefinition, BlockDefinitionError, defineBlock } from './define-block';
import { toolNameOf } from './tool-definition';

const schema = z.object({ text: z.string() });

describe('defineBlock', () => {
  it('returns a frozen definition with the given fields', () => {
    const block = defineBlock({ type: 'note', version: 1, schema, description: 'A note.' });
    expect(block).toMatchObject({ type: 'note', version: 1, schema, description: 'A note.' });
    expect(Object.isFrozen(block)).toBe(true);
  });

  it.each([
    ['', 'INVALID_TYPE'],
    ['Hero', 'INVALID_TYPE'],
    ['product_grid', 'INVALID_TYPE'],
    ['-hero', 'INVALID_TYPE'],
    ['~fallback', 'RESERVED_TYPE'],
  ])('rejects the type %j with %s', (type, code) => {
    expect(() => defineBlock({ type, version: 1, schema })).toThrowError(
      expect.objectContaining({ name: 'BlockDefinitionError', code }),
    );
  });

  // LLM APIs cap tool names at 64 characters and a block is offered as `block_<type>`.
  it('accepts a 58-character type, whose tool name is exactly 64 characters', () => {
    const type = `${'a'.repeat(28)}-${'b'.repeat(29)}`;
    expect(type).toHaveLength(58);
    expect(defineBlock({ type, version: 1, schema }).type).toBe(type);
    expect(toolNameOf(type)).toHaveLength(64);
  });

  it('rejects a 59-character type with INVALID_TYPE', () => {
    const type = 'a'.repeat(59);
    expect(() => defineBlock({ type, version: 1, schema })).toThrowError(
      expect.objectContaining({ code: 'INVALID_TYPE', message: expect.stringContaining('58') }),
    );
  });

  it.each([0, -1, 1.5, Number.NaN])('rejects the version %d', (version) => {
    expect(() => defineBlock({ type: 'note', version, schema })).toThrowError(BlockDefinitionError);
  });

  // The type system already rejects these; JavaScript callers and casts reach the run-time check.
  it('rejects a migration from another block type', () => {
    const other: AnyBlockDefinition = defineBlock({ type: 'other', version: 1, schema });
    expect(() =>
      defineBlock({
        type: 'note',
        version: 2,
        schema,
        migrate: { from: other as never, up: (p) => p },
      }),
    ).toThrowError(expect.objectContaining({ code: 'MIGRATION_TYPE_MISMATCH' }));
  });

  it('rejects a migration whose up is not a function', () => {
    const v1 = defineBlock({ type: 'note', version: 1, schema });
    expect(() =>
      defineBlock({
        type: 'note',
        version: 2,
        schema,
        migrate: { from: v1, up: undefined as never },
      }),
    ).toThrowError(expect.objectContaining({ code: 'MIGRATION_WITHOUT_UP' }));
  });

  it('rejects a migration that skips a version', () => {
    const v1: AnyBlockDefinition = defineBlock({ type: 'note', version: 1, schema });
    expect(() =>
      defineBlock({
        type: 'note',
        version: 3,
        schema,
        migrate: { from: v1 as never, up: (p) => p },
      }),
    ).toThrowError(expect.objectContaining({ code: 'MIGRATION_VERSION_GAP' }));
  });

  it('keeps a server loader and its cache strategy', () => {
    const load = async (props: { text: string }) => ({ length: props.text.length });
    const cache = {
      tags: (props: { text: string }) => [`note:${props.text}`],
      life: 'hours',
    } as const;
    const block = defineBlock({ type: 'note', version: 1, schema, load, cache });
    expect(block.load).toBe(load);
    expect(block.cache).toBe(cache);
  });

  it('rejects a loader without a cache strategy with LOAD_WITHOUT_CACHE', () => {
    expect(() =>
      defineBlock({ type: 'note', version: 1, schema, load: async () => ({}) }),
    ).toThrowError(expect.objectContaining({ code: 'LOAD_WITHOUT_CACHE' }));
  });

  it('rejects a cache strategy without a loader with CACHE_WITHOUT_LOAD', () => {
    expect(() =>
      defineBlock({ type: 'note', version: 1, schema, cache: { tags: () => [], life: 'max' } }),
    ).toThrowError(expect.objectContaining({ code: 'CACHE_WITHOUT_LOAD' }));
  });
});
