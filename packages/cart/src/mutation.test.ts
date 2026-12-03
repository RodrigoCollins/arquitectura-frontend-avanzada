import { describe, expect, it } from 'vitest';
import { MAX_QUANTITY } from './cart';
import { applyMutation, mutationFrom } from './mutation';

describe('applyMutation: a cart change as data', () => {
  const lines = [{ sku: 'MUG-2', quantity: 2 }];

  it('adds units, or sets the quantity of a line (0 removes it)', () => {
    expect(applyMutation(lines, { kind: 'add', sku: 'MUG-2', quantity: 1 })).toEqual({
      ok: true,
      value: [{ sku: 'MUG-2', quantity: 3 }],
    });
    expect(applyMutation(lines, { kind: 'add', sku: 'PAN-3', quantity: 1 })).toEqual({
      ok: true,
      value: [
        { sku: 'MUG-2', quantity: 2 },
        { sku: 'PAN-3', quantity: 1 },
      ],
    });
    expect(applyMutation(lines, { kind: 'set', sku: 'MUG-2', quantity: 5 })).toEqual({
      ok: true,
      value: [{ sku: 'MUG-2', quantity: 5 }],
    });
    expect(applyMutation(lines, { kind: 'set', sku: 'MUG-2', quantity: 0 })).toEqual({
      ok: true,
      value: [],
    });
  });

  it('answers the rules of the domain as errors', () => {
    expect(applyMutation(lines, { kind: 'add', sku: 'MUG-2', quantity: MAX_QUANTITY })).toEqual({
      ok: false,
      error: { code: 'QUANTITY_LIMIT', max: MAX_QUANTITY },
    });
    expect(applyMutation(lines, { kind: 'set', sku: 'PAN-3', quantity: 1 })).toEqual({
      ok: false,
      error: { code: 'NOT_IN_CART' },
    });
  });
});

describe('mutationFrom: a mutation from data the domain did not write', () => {
  it('reads the mutations it knows, and keeps only the keys they declare', () => {
    expect(mutationFrom({ kind: 'add', sku: 'MUG-2', quantity: 1, unitCents: 1 })).toEqual({
      ok: true,
      value: { kind: 'add', sku: 'MUG-2', quantity: 1 },
    });
    expect(mutationFrom({ kind: 'set', sku: 'MUG-2', quantity: 0 })).toEqual({
      ok: true,
      value: { kind: 'set', sku: 'MUG-2', quantity: 0 },
    });
  });

  it('answers INVALID_MUTATION for anything else, a throwing getter included', () => {
    const hostile = [
      null,
      'add MUG-2',
      { kind: 'remove', sku: 'MUG-2', quantity: 1 },
      { kind: 'add', sku: '<script>', quantity: 1 },
      { kind: 'add', sku: 'MUG-2', quantity: 0 },
      { kind: 'set', sku: 'MUG-2', quantity: -1 },
      { kind: 'set', sku: 'MUG-2', quantity: MAX_QUANTITY + 1 },
      { kind: 'add', sku: 'MUG-2', quantity: 1.5 },
      { kind: 'toString', sku: 'MUG-2', quantity: 1 },
      {
        get kind() {
          throw new Error('a getter that throws');
        },
      },
    ];
    for (const [index, raw] of hostile.entries()) {
      expect(mutationFrom(raw), `case ${index}`).toEqual({
        ok: false,
        error: { code: 'INVALID_MUTATION' },
      });
    }
  });
});
