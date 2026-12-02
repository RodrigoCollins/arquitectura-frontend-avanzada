import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { type AnyBlockDefinition, BlockDefinitionError, defineBlock } from './define-block';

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
});
