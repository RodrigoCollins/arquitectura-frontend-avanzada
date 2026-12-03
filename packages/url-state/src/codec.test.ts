import { describe, expect, it } from 'vitest';
import { createUrlCodec } from './codec';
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
const v2 = defineUrlVersion({
  version: 2,
  fields: {
    panel: token({ pattern: ID, maxLength: 64 }),
    select: tokenSet({ pattern: ID, maxLength: 64, maxItems: 8 }),
  },
  migrate: {
    from: v1,
    up: ({ tab, block }) => ({
      panel: tab === 'outline' ? '' : tab,
      select: block === '' ? [] : [block],
    }),
  },
});
const codec = createUrlCodec(v2);

describe('encode', () => {
  it('writes the empty query for the defaults, so the plain path is the default view', () => {
    expect(codec.encode(codec.defaults)).toBe('');
  });

  it('writes the version first, then each field that is not its default, in declared order', () => {
    expect(codec.encode({ panel: 'notes', select: ['quote-1', 'grid-1'] })).toBe(
      'v=2&panel=notes&select=grid-1,quote-1',
    );
    expect(codec.encode({ panel: '', select: ['grid-1'] })).toBe('v=2&select=grid-1');
  });

  it('reads each field of the state once: a getter cannot pass the check and write another value', () => {
    let reads = 0;
    const state = {
      get panel() {
        reads += 1;
        return reads === 1 ? 'notes' : 'x&v=9#';
      },
      select: [],
    };
    expect(codec.encode(state)).toBe('v=2&panel=notes');
  });

  it('throws on a state that is not one of its own: the caller has a bug, not the visitor', () => {
    expect(() => codec.encode({ panel: 'Notes', select: [] })).toThrow(/INVALID_STATE: panel/);
    expect(() => codec.encode({ panel: '', select: 'grid-1' } as never)).toThrow(/select/);
  });
});

describe('decode', () => {
  it('reads its own output back', () => {
    const state = { panel: 'notes', select: ['grid-1', 'quote-1'] };
    expect(codec.decode(`?${codec.encode(state)}`)).toEqual({
      state,
      version: 2,
      canonical: 'v=2&panel=notes&select=grid-1,quote-1',
      issues: [],
    });
  });

  it('reads a link of version 1, which had no v, through the migration', () => {
    expect(codec.decode('?tab=notes&block=grid-1')).toEqual({
      state: { panel: 'notes', select: ['grid-1'] },
      version: 1,
      canonical: 'v=2&panel=notes&select=grid-1',
      issues: [],
    });
    expect(codec.decode('').state).toEqual(codec.defaults);
  });

  it('canonicalizes: order, repeats, escapes and defaults written out do not change the state', () => {
    const decoded = codec.decode('?select=quote-1,grid-1,grid-1&panel=n%6Ftes&v=2&');
    expect(decoded.state).toEqual({ panel: 'notes', select: ['grid-1', 'quote-1'] });
    expect(decoded.canonical).toBe('v=2&panel=notes&select=grid-1,quote-1');
    expect(codec.decode('?v=2&panel=&select=').canonical).toBe('');
  });

  it('keeps the rest of a link when one field is invalid, and says which field', () => {
    expect(codec.decode('?v=2&panel=Notes&select=grid-1')).toEqual({
      state: { panel: '', select: ['grid-1'] },
      version: 2,
      canonical: 'v=2&select=grid-1',
      issues: [{ code: 'INVALID_VALUE', param: 'panel' }],
    });
  });

  it('drops a parameter it does not know without naming it: a key is visitor text', () => {
    const decoded = codec.decode('?v=2&utm_source=x&__proto__=1&tab=notes');
    expect(decoded.state).toEqual(codec.defaults);
    expect(decoded.issues).toEqual([
      { code: 'UNKNOWN_PARAM' },
      { code: 'UNKNOWN_PARAM' },
      { code: 'UNKNOWN_PARAM' },
    ]);
  });

  it('gives a repeated parameter its default: neither the first nor the last wins', () => {
    expect(codec.decode('?v=2&panel=notes&panel=outline').issues).toEqual([
      { code: 'DUPLICATE_PARAM', param: 'panel' },
    ]);
  });

  it('reads a link it cannot place in a version as the defaults', () => {
    for (const search of ['?v=3&panel=notes', '?v=02&panel=notes', '?v=&panel=notes', '?v=1&v=2']) {
      const decoded = codec.decode(search);
      expect(decoded.state, search).toEqual(codec.defaults);
      expect(decoded.version, search).toBeNull();
      expect(decoded.canonical, search).toBe('');
    }
    expect(codec.decode('?v=3').issues).toEqual([{ code: 'UNKNOWN_VERSION' }]);
  });

  it('drops a piece it cannot decode and keeps the rest of the link', () => {
    expect(codec.decode('?v=2&select=grid-1&utm_campaign=100%')).toEqual({
      state: { panel: '', select: ['grid-1'] },
      version: 2,
      canonical: 'v=2&select=grid-1',
      issues: [{ code: 'MALFORMED' }],
    });
  });

  it('reads input over its limits as the defaults, without parsing it', () => {
    expect(codec.decode(`?panel=${'a'.repeat(5000)}`).issues).toEqual([{ code: 'TOO_LONG' }]);
    expect(codec.decode(`?${'a=1&'.repeat(40)}`).issues).toEqual([{ code: 'TOO_MANY_PARAMS' }]);
  });

  it('never throws, whatever it is given', () => {
    for (const search of ['?%E0%A4%A', '?panel=%', '?%=1', 42, null, { toString: () => '?v=2' }]) {
      expect(() => codec.decode(search as string)).not.toThrow();
    }
    expect(codec.decode('?v=2&panel=%').issues).toEqual([{ code: 'MALFORMED' }]);
    expect(codec.decode(42 as never).issues).toEqual([{ code: 'MALFORMED' }]);
  });

  it('reads a migration that answers a getter that throws, a hole or a proxy as the defaults', () => {
    const answers: Record<string, () => unknown> = {
      getter: () => ({
        get panel(): string {
          throw new Error('boom');
        },
      }),
      // biome-ignore lint/suspicious/noSparseArray: the hole is the case under test
      hole: () => ({ panel: '', select: [, 'grid-1'] }),
      proxy: () =>
        new Proxy(
          {},
          {
            get() {
              throw new Error('trap');
            },
          },
        ),
    };
    for (const [name, answer] of Object.entries(answers)) {
      const broken = createUrlCodec(
        defineUrlVersion({
          version: 2,
          fields: {
            panel: token({ pattern: ID, maxLength: 64 }),
            select: tokenSet({ pattern: ID, maxLength: 64, maxItems: 8 }),
          },
          migrate: {
            from: v1,
            up: ({ tab }) => (tab === 'outline' ? { panel: '', select: [] } : (answer() as never)),
          },
        }),
      );
      expect(() => broken.decode('?tab=notes'), name).not.toThrow();
      expect(broken.decode('?tab=notes').issues, name).toEqual([{ code: 'MIGRATION_FAILED' }]);
    }
  });

  it('reads a migration that throws as the defaults, with the version the link said', () => {
    const broken = createUrlCodec(
      defineUrlVersion({
        version: 2,
        fields: { panel: token({ pattern: ID, maxLength: 64 }) },
        migrate: {
          from: v1,
          up: ({ tab }) => {
            if (tab === 'notes') throw new Error('not yet');
            return { panel: '' };
          },
        },
      }),
    );
    expect(broken.decode('?tab=notes')).toEqual({
      state: { panel: '' },
      version: 1,
      canonical: '',
      issues: [{ code: 'MIGRATION_FAILED' }],
    });
  });
});

describe('createUrlCodec', () => {
  it('knows the longest query it can write, and refuses a definition over its limit', () => {
    expect(codec.maxLength).toBe(
      'v=2'.length + '&panel='.length + 64 + '&select='.length + 8 * 65 - 1,
    );
    expect(() => createUrlCodec(v2, { maxLength: 512 })).toThrow(/TOO_LONG.*601/);
  });

  it('refuses a version it could write and not read: more fields than pieces, or a longer limit', () => {
    const fields = Object.fromEntries(
      Array.from({ length: 32 }, (_, index) => [`f${index}`, choice(['a', 'b'], 'a')]),
    );
    const wide = defineUrlVersion({
      version: 2,
      fields,
      migrate: { from: v1, up: () => defineUrlVersion({ version: 1, fields }).defaults as never },
    });
    expect(() => createUrlCodec(wide)).toThrow(/TOO_MANY_PARAMS/);
    expect(() => createUrlCodec(v2, { maxLength: 4096 })).toThrow(/INVALID_LIMIT.*2048/);
  });

  it('refuses a chain that does not count from version 1', () => {
    const orphan = { version: 2, fields: v1.fields, defaults: v1.defaults };
    expect(() => createUrlCodec(orphan)).toThrow(/INVALID_MIGRATION/);
  });

  it('describes every version as plain data, oldest first', () => {
    expect(codec.describe()).toEqual([
      {
        version: 1,
        fields: {
          tab: { kind: 'choice', values: ['outline', 'notes'], default: 'outline' },
          block: { kind: 'token', pattern: ID.source, maxLength: 64 },
        },
      },
      {
        version: 2,
        fields: {
          panel: { kind: 'token', pattern: ID.source, maxLength: 64 },
          select: { kind: 'token-set', pattern: ID.source, maxLength: 64, maxItems: 8 },
        },
      },
    ]);
  });
});
