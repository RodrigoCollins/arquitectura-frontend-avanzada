import type { Quote } from '@afa/cart';
import { describe, expect, it } from 'vitest';
import {
  type CheckoutQuote,
  EMPTY_QUOTE,
  estimate,
  latestOnly,
  type QuoteAnswer,
  quoteProblem,
  rejectionMessage,
  settleQuote,
} from './checkout-state';

const mug = { sku: 'MUG-2', quantity: 2 };
const quote: Quote = {
  lines: [{ sku: 'MUG-2', name: 'Enamel mug', quantity: 2, unitCents: 1450, lineCents: 2900 }],
  unavailable: [],
  itemCount: 2,
  subtotalCents: 2900,
  currency: 'EUR',
};
const confirmed: CheckoutQuote = { ...EMPTY_QUOTE, lines: [mug], quote };

describe('estimate: the optimistic quote while the server prices the new lines', () => {
  it('prices the new quantities with the unit prices the server gave last', () => {
    expect(estimate(confirmed, [{ sku: 'MUG-2', quantity: 3 }])).toEqual({
      lines: [{ sku: 'MUG-2', quantity: 3 }],
      quote: {
        lines: [
          { sku: 'MUG-2', name: 'Enamel mug', quantity: 3, unitCents: 1450, lineCents: 4350 },
        ],
        unavailable: [],
        itemCount: 3,
        subtotalCents: 4350,
        currency: 'EUR',
      },
      estimated: true,
      problem: null,
    });
  });

  it('has no subtotal while a line has no known price: it never invents one', () => {
    const next = estimate(confirmed, [mug, { sku: 'PAN-3', quantity: 1 }]);
    expect(next.quote).toBeNull();
    expect(next.estimated).toBe(true);
  });
});

describe('settleQuote: the server answer replaces the estimate, or the estimate rolls back', () => {
  it('takes the server quote for the lines it priced', () => {
    const answer: QuoteAnswer = { ok: true, value: quote };
    expect(settleQuote(EMPTY_QUOTE, [mug], answer)).toEqual({
      lines: [mug],
      quote,
      estimated: false,
      problem: null,
    });
  });

  it('says why when pricing fails, and keeps the quote marked as an estimate if the lines changed', () => {
    const failed: QuoteAnswer = { ok: false, error: { code: 'INTERNAL', errorId: 'err-7' } };
    const more = [{ sku: 'MUG-2', quantity: 3 }];
    expect(settleQuote(confirmed, more, failed)).toEqual({
      ...estimate(confirmed, more),
      problem: 'Prices could not be updated (error err-7)',
    });
    expect(settleQuote(confirmed, [mug], failed)).toEqual({
      ...confirmed,
      problem: 'Prices could not be updated (error err-7)',
    });
    expect(settleQuote(confirmed, [mug], null).problem).toBe(
      'Prices could not be updated: offline?',
    );
  });
});

describe('latestOnly: answers that arrive out of order', () => {
  it('lets only the newest request settle', async () => {
    const settled: string[] = [];
    const resolvers: ((value: string) => void)[] = [];
    const run = latestOnly(
      (label: string) => new Promise<string>((resolve) => resolvers.push(() => resolve(label))),
      (answer: string | null) => settled.push(answer ?? 'null'),
    );
    const first = run('first');
    const second = run('second');
    resolvers[1]?.('second');
    await second;
    resolvers[0]?.('first');
    await first;
    expect(settled).toEqual(['second']);
  });

  it('settles a failed request as null, if it is still the newest', async () => {
    const settled: unknown[] = [];
    await latestOnly(
      async () => {
        throw new TypeError('Failed to fetch');
      },
      (answer) => settled.push(answer),
    )('x');
    expect(settled).toEqual([null]);
  });
});

describe('messages', () => {
  it('has a sentence for every code a quote or a rollback can carry', () => {
    expect(quoteProblem({ code: 'MIXED_CURRENCIES' })).toBe('Your cart mixes currencies');
    expect(quoteProblem({ code: 'RATE_LIMITED' })).toBe('Too many updates: wait a moment');
    expect(rejectionMessage({ code: 'QUANTITY_LIMIT', max: 99 })).toBe('at most 99 of one product');
    expect(rejectionMessage({ code: 'REFUSED' })).toBe('the server refused the change');
  });
});
