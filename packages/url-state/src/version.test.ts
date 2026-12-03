import { describe, expect, it } from 'vitest';
import { UrlDefinitionError } from './errors';
import { choice, token, tokenSet } from './kinds';
import { defineUrlVersion } from './version';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const v1 = defineUrlVersion({
  version: 1,
  fields: {
    tab: choice(['outline', 'notes'], 'outline'),
    block: token({ pattern: ID, maxLength: 64 }),
  },
});

describe('defineUrlVersion', () => {
  it('keeps its number and fields, and gives the defaults of every field', () => {
    expect(v1.version).toBe(1);
    expect(Object.keys(v1.fields)).toEqual(['tab', 'block']);
    expect(v1.defaults).toEqual({ tab: 'outline', block: '' });
  });

  it('migrates from the version before it, with the state of that version', () => {
    const v2 = defineUrlVersion({
      version: 2,
      fields: { select: tokenSet({ pattern: ID, maxLength: 64, maxItems: 8 }) },
      migrate: { from: v1, up: ({ block }) => ({ select: block === '' ? [] : [block] }) },
    });
    expect(v2.migrate?.from).toBe(v1);
    expect(v2.defaults).toEqual({ select: [] });
  });

  it('refuses a migration that skips a version, and a later version without one', () => {
    expect(() =>
      defineUrlVersion({
        version: 3,
        fields: { tab: choice(['outline'], 'outline') },
        migrate: { from: v1, up: () => ({ tab: 'outline' as const }) },
      }),
    ).toThrow(/INVALID_MIGRATION/);
    expect(() =>
      defineUrlVersion({ version: 2, fields: { tab: choice(['outline'], 'outline') } } as never),
    ).toThrow(/INVALID_MIGRATION/);
  });

  it('refuses a migration that changes what the empty URL means', () => {
    expect(() =>
      defineUrlVersion({
        version: 2,
        fields: { panel: token({ pattern: ID, maxLength: 64 }) },
        // The empty URL was the outline tab; under version 2 it would be no panel at all.
        migrate: { from: v1, up: ({ tab }) => ({ panel: tab }) },
      }),
    ).toThrow(/DEFAULTS_DRIFT/);
  });

  it('refuses the reserved key v, a key that is not short kebab-case, and no fields', () => {
    const kind = choice(['a'], 'a');
    expect(() => defineUrlVersion({ version: 1, fields: { v: kind } })).toThrow(/INVALID_KEY/);
    expect(() => defineUrlVersion({ version: 1, fields: { Tab: kind } })).toThrow(/INVALID_KEY/);
    expect(() =>
      defineUrlVersion({ version: 1, fields: { 'a-very-long-key-name': kind } }),
    ).toThrow(UrlDefinitionError);
    expect(() => defineUrlVersion({ version: 1, fields: {} })).toThrow(/INVALID_KEY/);
    expect(() => defineUrlVersion({ version: 0 as 1, fields: { a: kind } })).toThrow(
      /INVALID_VERSION/,
    );
  });
});
