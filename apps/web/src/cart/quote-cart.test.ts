import { cartPricing, MAX_LINES, staticPriceList } from '@afa/cart';
import type { ServerRuntime } from '@afa/server-functions';
import { describe, expect, it, vi } from 'vitest';
import { quoteCartFunction } from './quote-cart';

const prices = staticPriceList([
  { sku: 'MUG-2', name: 'Enamel mug', unitCents: 1450, currency: 'EUR' },
]);
const quoteCart = quoteCartFunction(cartPricing({ prices }));

/** Nobody signed in: the cart quote is public. */
const runtime = (): ServerRuntime<never> => ({
  session: { current: async () => null },
  report: vi.fn(),
  errorId: () => 'err-1',
});

describe('quoteCart: the cart domain behind a server function', () => {
  it('is public: the browser cart of a visitor who never signed in', () => {
    expect(quoteCart.policy.name).toBe('public');
  });

  it('prices the lines with the server catalog, whatever prices the browser believed', async () => {
    const result = await quoteCart.call(
      { lines: [{ sku: 'MUG-2', quantity: 2, unitCents: 1 }] },
      runtime(),
    );
    expect(result).toEqual({
      ok: true,
      value: {
        lines: [
          { sku: 'MUG-2', name: 'Enamel mug', quantity: 2, unitCents: 1450, lineCents: 2900 },
        ],
        unavailable: [],
        itemCount: 2,
        subtotalCents: 2900,
        currency: 'EUR',
      },
    });
  });

  it('bounds the input before the domain sees it', async () => {
    const tooMany = Array.from({ length: MAX_LINES + 1 }, (_, index) => ({
      sku: `SKU-${index}`,
      quantity: 1,
    }));
    for (const raw of [
      { lines: tooMany },
      { lines: 'MUG-2' },
      { lines: [{ sku: 'x'.repeat(33), quantity: 1 }] },
      null,
    ]) {
      const result = await quoteCart.call(raw, runtime());
      expect(result.ok || result.error.code).toBe('INVALID_INPUT');
    }
  });

  it('answers the domain errors as domain errors', async () => {
    const result = await quoteCart.call(
      {
        lines: [
          { sku: 'MUG-2', quantity: 1 },
          { sku: 'MUG-2', quantity: 1 },
        ],
      },
      runtime(),
    );
    expect(result).toEqual({ ok: false, error: { code: 'DUPLICATE_SKU' } });
  });

  it('answers INTERNAL with an id when the price list fails, never its message', async () => {
    const failing = quoteCartFunction(
      cartPricing({
        prices: {
          pricesOf: async () => {
            throw new Error('catalog token tok_123 expired');
          },
        },
      }),
    );
    const context = runtime();
    const result = await failing.call({ lines: [{ sku: 'MUG-2', quantity: 1 }] }, context);
    expect(result).toEqual({ ok: false, error: { code: 'INTERNAL', errorId: 'err-1' } });
    expect(JSON.stringify(result)).not.toContain('tok_123');
    expect(context.report).toHaveBeenCalledOnce();
  });
});
