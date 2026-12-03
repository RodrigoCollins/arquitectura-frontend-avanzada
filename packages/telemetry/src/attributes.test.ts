import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { ATTRIBUTES, isAttributeValue, redactAttributes } from './attributes';

describe('redactAttributes', () => {
  it('keeps the listed keys whose values have the shape of their kind', () => {
    expect(
      redactAttributes({
        'afa.fn': 'syncCart',
        'afa.outcome': 'QUANTITY_LIMIT',
        'afa.sync.batch': 3,
        'gen_ai.request.model': 'model-small-2026-11',
      }),
    ).toEqual({
      attributes: {
        'afa.fn': 'syncCart',
        'afa.outcome': 'QUANTITY_LIMIT',
        'afa.sync.batch': 3,
        'gen_ai.request.model': 'model-small-2026-11',
      },
      dropped: 0,
    });
  });

  it('drops a key the list does not name, and counts it: the allow-list is the redaction', () => {
    expect(
      redactAttributes({ 'afa.fn': 'syncCart', 'user.email': 'ana@example.com', cartId: 'c-1' }),
    ).toEqual({ attributes: { 'afa.fn': 'syncCart' }, dropped: 2 });
  });

  it.each([
    ['free text in a name', 'afa.fn', 'sync cart for ana@example.com'],
    ['an email as a code', 'afa.outcome', 'ana@example.com'],
    ['a negative count', 'afa.sync.batch', -1],
    ['a fractional count', 'afa.sync.batch', 1.5],
    ['a count as a string', 'afa.sync.batch', '3'],
    ['an id with a slash', 'afa.error_id', '../etc/passwd'],
    ['a long code', 'afa.outcome', `A${'B'.repeat(64)}`],
    ['a route with a query', 'afa.route', '/cart?email=ana@example.com'],
  ])('drops %s', (_, key, value) => {
    expect(redactAttributes({ [key]: value })).toEqual({ attributes: {}, dropped: 1 });
  });

  it('reads untrusted input without throwing: a getter that throws drops its key', () => {
    const hostile = {
      'afa.fn': 'quoteCart',
      get 'afa.outcome'(): string {
        throw new Error('no');
      },
    };
    expect(redactAttributes(hostile)).toEqual({
      attributes: { 'afa.fn': 'quoteCart' },
      dropped: 1,
    });
    expect(redactAttributes(null)).toEqual({ attributes: {}, dropped: 0 });
    expect(
      redactAttributes(
        new Proxy(
          {},
          {
            ownKeys: () => {
              throw new Error('trap');
            },
          },
        ),
      ),
    ).toEqual({
      attributes: {},
      dropped: 1,
    });
  });

  it('never lets through a key off the list, nor a string with a space, an @ or a newline', () => {
    const anyKey = fc.oneof(fc.constantFrom(...Object.keys(ATTRIBUTES)), fc.string());
    const anyValue = fc.oneof(
      fc.string(),
      fc.integer(),
      fc.double(),
      fc.boolean(),
      fc.constant(null),
    );
    fc.assert(
      fc.property(fc.dictionary(anyKey, anyValue), (raw) => {
        const { attributes } = redactAttributes(raw);
        for (const [key, value] of Object.entries(attributes)) {
          expect(Object.keys(ATTRIBUTES)).toContain(key);
          expect(isAttributeValue(key, value)).toBe(true);
          if (typeof value === 'string') expect(value).not.toMatch(/[\s@]/);
        }
      }),
    );
  });
});
