import { describe, expect, it } from 'vitest';
import { UrlDefinitionError } from './errors';
import { choice, token, tokenSet } from './kinds';

const BLOCK_ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

describe('choice', () => {
  const tab = choice(['outline', 'notes'], 'outline');

  it('parses one of its values, case and all, and nothing else', () => {
    expect(tab.parse('notes')).toBe('notes');
    expect(tab.parse('Notes')).toBeUndefined();
    expect(tab.parse('')).toBeUndefined();
    expect(tab.parse('constructor')).toBeUndefined();
  });

  it('formats a value as itself and accepts only its values', () => {
    expect(tab.format('notes')).toBe('notes');
    expect(tab.accepts('outline')).toBe(true);
    expect(tab.accepts('toString')).toBe(false);
    expect(tab.accepts(1)).toBe(false);
  });

  it('describes itself as plain data, the form a released snapshot pins', () => {
    expect(tab.description).toEqual({
      kind: 'choice',
      values: ['outline', 'notes'],
      default: 'outline',
    });
    expect(tab.maxLength).toBe(7);
  });

  it('refuses at definition a default it does not list, a repeated value or one a URL escapes', () => {
    expect(() => choice(['a', 'b'], 'c' as 'a')).toThrow(UrlDefinitionError);
    expect(() => choice(['a', 'a'], 'a')).toThrow(/DUPLICATE_VALUE|repeats/);
    expect(() => choice(['a b'], 'a b')).toThrow(/unreserved/);
    expect(() => choice([], '' as never)).toThrow(UrlDefinitionError);
  });
});

describe('token', () => {
  const block = token({ pattern: BLOCK_ID, maxLength: 64 });

  it('parses a value of its pattern, or the empty string, which means none', () => {
    expect(block.parse('grid-1')).toBe('grid-1');
    expect(block.parse('')).toBe('');
    expect(block.default).toBe('');
    expect(block.parse('Grid-1')).toBeUndefined();
    expect(block.parse('grid--1')).toBeUndefined();
    expect(block.parse('a'.repeat(65))).toBeUndefined();
  });

  it('accepts only strings its parser would return', () => {
    expect(block.accepts('hero-1')).toBe(true);
    expect(block.accepts('hero 1')).toBe(false);
    expect(block.accepts(['hero-1'])).toBe(false);
  });

  it('never accepts a value with a character a URL would escape, whatever the pattern allows', () => {
    expect(() => token({ pattern: /^[a-z ]+$/, maxLength: 8 }).parse('a b')).not.toThrow();
    expect(token({ pattern: /^[a-z ]+$/, maxLength: 8 }).parse('a b')).toBeUndefined();
    expect(() => token({ pattern: /^[a-z]+$/g, maxLength: 8 })).toThrow(/INVALID_PATTERN|flag/);
    expect(() => token({ pattern: /[a-z]+/, maxLength: 8 })).toThrow(/anchored/);
    expect(() => token({ pattern: BLOCK_ID, maxLength: 0 })).toThrow(UrlDefinitionError);
  });

  it('refuses at definition any flag: the released description pins the source only', () => {
    expect(() => token({ pattern: /^[a-z]+$/i, maxLength: 8 })).toThrow(/INVALID_PATTERN/);
    expect(() => token({ pattern: /^[a-z]+$/u, maxLength: 8 })).toThrow(/INVALID_PATTERN/);
  });

  it('tests the whole value even when the pattern only looks anchored', () => {
    const loose = token({ pattern: /^a|b$/, maxLength: 8 });
    expect(loose.parse('a')).toBe('a');
    expect(loose.parse('axyz')).toBeUndefined();
    expect(loose.parse('xyzb')).toBeUndefined();
  });
});

describe('tokenSet', () => {
  const select = tokenSet({ pattern: BLOCK_ID, maxLength: 64, maxItems: 3 });

  it('parses a comma-separated list into a sorted set, and the empty string into none', () => {
    expect(select.parse('quote-1,grid-1')).toEqual(['grid-1', 'quote-1']);
    expect(select.parse('grid-1,grid-1')).toEqual(['grid-1']);
    expect(select.parse('')).toEqual([]);
    expect(select.default).toEqual([]);
  });

  it('refuses an empty item, an invalid item or more items than it holds', () => {
    expect(select.parse('grid-1,,quote-1')).toBeUndefined();
    expect(select.parse('grid-1,Quote')).toBeUndefined();
    expect(select.parse('a,b,c,d')).toBeUndefined();
  });

  it('formats a set in its canonical order, without repeats', () => {
    expect(select.format(['quote-1', 'grid-1', 'quote-1'])).toBe('grid-1,quote-1');
    expect(select.canonical(['b', 'a'])).toEqual(['a', 'b']);
    expect(select.maxLength).toBe(3 * 64 + 2);
  });

  it('accepts no array with a hole or an empty item: each would write a query it cannot read', () => {
    // biome-ignore lint/suspicious/noSparseArray: the hole is the case under test
    expect(select.accepts([, 'grid-1'])).toBe(false);
    expect(select.accepts(['', 'grid-1'])).toBe(false);
    const loose = tokenSet({ pattern: /^[a-z]*$/, maxLength: 4, maxItems: 3 });
    expect(loose.accepts([''])).toBe(false);
    expect(loose.parse(',a')).toBeUndefined();
  });

  it('accepts only arrays of valid, distinct items within its size', () => {
    expect(select.accepts(['grid-1'])).toBe(true);
    expect(select.accepts(['grid-1', 'grid-1'])).toBe(false);
    expect(select.accepts(['a', 'b', 'c', 'd'])).toBe(false);
    expect(select.accepts('grid-1')).toBe(false);
  });
});
