import { describe, expect, it } from 'vitest';
import { type Price, quote } from './pricing';

const mug: Price = { sku: 'MUG-2', name: 'Enamel mug', unitCents: 1450, currency: 'EUR' };
const pan: Price = { sku: 'PAN-3', name: 'Carbon steel pan', unitCents: 5900, currency: 'EUR' };

describe('quote', () => {
  it('prices each line and adds them up, in the order of the lines', () => {
    expect(
      quote(
        [
          { sku: 'PAN-3', quantity: 1 },
          { sku: 'MUG-2', quantity: 3 },
        ],
        [mug, pan],
      ),
    ).toEqual({
      ok: true,
      value: {
        lines: [
          { sku: 'PAN-3', name: 'Carbon steel pan', quantity: 1, unitCents: 5900, lineCents: 5900 },
          { sku: 'MUG-2', name: 'Enamel mug', quantity: 3, unitCents: 1450, lineCents: 4350 },
        ],
        unavailable: [],
        itemCount: 4,
        subtotalCents: 10250,
        currency: 'EUR',
      },
    });
  });

  it('lists a line with no price as unavailable, outside the subtotal', () => {
    const result = quote(
      [
        { sku: 'MUG-2', quantity: 1 },
        { sku: 'GONE-9', quantity: 2 },
      ],
      [mug],
    );
    expect(result.ok && result.value.unavailable).toEqual(['GONE-9']);
    expect(result.ok && result.value.subtotalCents).toBe(1450);
    expect(result.ok && result.value.itemCount).toBe(1);
  });

  it('has no currency for an empty quote', () => {
    expect(quote([], [mug])).toEqual({
      ok: true,
      value: { lines: [], unavailable: [], itemCount: 0, subtotalCents: 0, currency: null },
    });
  });

  it('refuses to add up two currencies', () => {
    expect(
      quote(
        [
          { sku: 'MUG-2', quantity: 1 },
          { sku: 'PAN-3', quantity: 1 },
        ],
        [mug, { ...pan, currency: 'USD' }],
      ),
    ).toEqual({ ok: false, error: { code: 'MIXED_CURRENCIES' } });
  });

  it('treats a price it cannot trust as no price: the line is unavailable, never mispriced', () => {
    const lines = [{ sku: 'MUG-2', quantity: 1 }];
    const broken: unknown[] = [
      { ...mug, unitCents: -1 },
      { ...mug, unitCents: 14.5 },
      { ...mug, unitCents: Number.NaN },
      { ...mug, unitCents: Number.MAX_SAFE_INTEGER },
      { ...mug, currency: 'euro' },
      { ...mug, name: 42 },
      null,
    ];
    for (const price of broken) {
      const result = quote(lines, [price as Price]);
      expect(result.ok && result.value.unavailable, JSON.stringify(price)).toEqual(['MUG-2']);
    }
  });

  it('treats two different prices for one SKU as no price', () => {
    const result = quote([{ sku: 'MUG-2', quantity: 1 }], [mug, { ...mug, unitCents: 1 }]);
    expect(result.ok && result.value.unavailable).toEqual(['MUG-2']);
  });
});
