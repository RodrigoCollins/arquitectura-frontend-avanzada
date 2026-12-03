import { blockTag } from '@afa/registry';
import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { cacheTagOf, familyOf, MAX_TAG_LENGTH, tags, UndeclaredTagError } from './tags';

describe('tags', () => {
  it('builds one tag per family, the block tag as the registry builds it', () => {
    expect(tags.page('home')).toBe('page:home');
    expect(tags.product('KETTLE-1')).toBe('product:KETTLE-1');
    expect(tags.remote('reviews')).toBe('remote:reviews');
    fc.assert(
      fc.property(fc.stringMatching(/^[a-z0-9]+(?:-[a-z0-9]+)*$/), (id) => {
        expect(tags.block(id)).toBe(blockTag(id));
      }),
    );
  });
});

describe('familyOf', () => {
  it('names the declared family of a tag', () => {
    expect(familyOf('block:hero-1')).toBe('block');
    expect(familyOf('product:KETTLE-1')).toBe('product');
  });

  it('is null for a family no one declared, an empty id, a space or a tag Next.js would skip', () => {
    expect(familyOf('prodcut:KETTLE-1')).toBeNull();
    expect(familyOf('product:')).toBeNull();
    expect(familyOf(':KETTLE-1')).toBeNull();
    expect(familyOf('product:KETTLE 1')).toBeNull();
    expect(familyOf(`product:${'K'.repeat(MAX_TAG_LENGTH)}`)).toBeNull();
    expect(familyOf('toString:x')).toBeNull();
    expect(familyOf('__proto__:x')).toBeNull();
  });
});

describe('cacheTagOf', () => {
  it('returns a tag of the allowed families, and throws a named error for any other', () => {
    expect(cacheTagOf('product:MUG-2', ['block', 'product'])).toBe('product:MUG-2');
    expect(() => cacheTagOf('page:home', ['block', 'product'])).toThrow(UndeclaredTagError);
    expect(() => cacheTagOf('price:MUG-2', ['product'])).toThrow(
      'cache tag "price:MUG-2" is not of a family this scope declares (product)',
    );
  });
});
