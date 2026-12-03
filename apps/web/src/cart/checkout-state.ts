import type { CartLine, MutationError, Quote } from '@afa/cart';
import type { Rejection } from '@afa/sync';
import type { quoteCart } from '../app/actions';

/** What the `quoteCart` Server Action answers; `null` when the call itself failed. */
export type QuoteAnswer = Awaited<ReturnType<typeof quoteCart>>;
type QuoteFailure = Extract<QuoteAnswer, { readonly ok: false }>['error'];

/**
 * The checkout's server state: the quote the server gave for some lines. The lines are the
 * browser's; the prices are the server's, so the browser may estimate them, never decide them.
 */
export type CheckoutQuote = {
  /** The lines `quote` prices. */
  readonly lines: readonly CartLine[];
  readonly quote: Quote | null;
  /** True while it is the browser's estimate, not the server's answer. */
  readonly estimated: boolean;
  /** Why the last quote failed; the quote shown is then the last one that did not. */
  readonly problem: string | null;
};

export const EMPTY_QUOTE: CheckoutQuote = {
  lines: [],
  quote: null,
  estimated: false,
  problem: null,
};

/**
 * The optimistic quote for `lines`: the unit prices of the last quote times the new quantities.
 * A line with no known price leaves the quote empty: an estimate never invents a price.
 */
export function estimate(current: CheckoutQuote, lines: readonly CartLine[]): CheckoutQuote {
  const known = new Map(current.quote?.lines.map((line) => [line.sku, line]));
  const priced = lines.map(({ sku, quantity }) => {
    const line = known.get(sku);
    return line && { ...line, quantity, lineCents: line.unitCents * quantity };
  });
  const quote: Quote | null = priced.every((line) => line !== undefined)
    ? {
        lines: priced,
        unavailable: [],
        itemCount: priced.reduce((sum, line) => sum + line.quantity, 0),
        subtotalCents: priced.reduce((sum, line) => sum + line.lineCents, 0),
        currency: current.quote?.currency ?? null,
      }
    : null;
  return { lines, quote, estimated: true, problem: null };
}

/**
 * The server's answer for `lines`. On a failure the estimate goes away with the request, and what
 * stays is honest: the last confirmed quote if it priced these very lines, or else an estimate
 * still marked as one (a subtotal of other quantities shown as confirmed would be a wrong price).
 */
export function settleQuote(
  current: CheckoutQuote,
  lines: readonly CartLine[],
  answer: QuoteAnswer | null,
): CheckoutQuote {
  if (answer !== null && answer.ok) {
    return { lines, quote: answer.value, estimated: false, problem: null };
  }
  const problem =
    answer === null ? 'Prices could not be updated: offline?' : quoteProblem(answer.error);
  const same = JSON.stringify(current.lines) === JSON.stringify(lines);
  return { ...(same ? current : estimate(current, lines)), problem };
}

/**
 * Wraps a request so only the newest one settles: an older answer that arrives later (a slow
 * response, a retry that overtook it) is dropped instead of overwriting a newer quote. A request
 * that rejects settles as `null`.
 */
export function latestOnly<Q, A>(
  request: (query: Q) => Promise<A>,
  settle: (answer: A | null, query: Q) => void,
): (query: Q) => Promise<void> {
  let latest = 0;
  return async (query) => {
    latest += 1;
    const ticket = latest;
    let answer: A | null;
    try {
      answer = await request(query);
    } catch {
      answer = null;
    }
    if (ticket === latest) settle(answer, query);
  };
}

/** What the checkout says when pricing fails. A missing code is a type error in `default`. */
export function quoteProblem(error: QuoteFailure): string {
  switch (error.code) {
    case 'MIXED_CURRENCIES':
      return 'Your cart mixes currencies';
    case 'RATE_LIMITED':
      return 'Too many updates: wait a moment';
    case 'INTERNAL':
      return `Prices could not be updated (error ${error.errorId})`;
    case 'INVALID_INPUT':
    case 'UNAUTHENTICATED':
    case 'FORBIDDEN':
    case 'INVALID_CART_ID':
    case 'INVALID_SKU':
    case 'INVALID_QUANTITY':
    case 'QUANTITY_LIMIT':
    case 'CART_FULL':
    case 'NOT_IN_CART':
    case 'DUPLICATE_SKU':
    case 'INVALID_LINES':
      return 'This cart cannot be priced';
    default: {
      const unreachable: never = error;
      void unreachable;
      return 'Prices could not be updated';
    }
  }
}

/** Why the server rolled a change back, as the end of "… was undone: <reason>". */
export function rejectionMessage(error: Rejection<unknown, MutationError>['error']): string {
  switch (error.code) {
    case 'QUANTITY_LIMIT':
      return `at most ${error.max} of one product`;
    case 'CART_FULL':
      return `at most ${error.max} products in a cart`;
    case 'NOT_IN_CART':
      return 'the product left the cart on another device';
    case 'REFUSED':
      return 'the server refused the change';
    case 'INVALID_CART_ID':
    case 'INVALID_SKU':
    case 'INVALID_QUANTITY':
    case 'DUPLICATE_SKU':
    case 'INVALID_LINES':
    case 'INVALID_MUTATION':
      return 'the change was not valid';
    default: {
      const unreachable: never = error;
      void unreachable;
      return 'the server did not accept it';
    }
  }
}
