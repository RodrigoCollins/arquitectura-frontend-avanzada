import type { CartLine, Result } from './cart';

/** What the price list says about one SKU (a type alias, as in `cart.ts`). Integer minor units: no floating point money. */
export type Price = {
  readonly sku: string;
  readonly name: string;
  readonly unitCents: number;
  /** ISO 4217 code, e.g. `EUR`. */
  readonly currency: string;
};

export type QuotedLine = {
  readonly sku: string;
  readonly name: string;
  readonly quantity: number;
  readonly unitCents: number;
  readonly lineCents: number;
};

export type Quote = {
  readonly lines: readonly QuotedLine[];
  /** SKUs of the cart with no price: no longer sold, or a price the domain could not trust. */
  readonly unavailable: readonly string[];
  readonly itemCount: number;
  readonly subtotalCents: number;
  /** `null` when nothing is priced. */
  readonly currency: string | null;
};

export type QuoteError = { readonly code: 'MIXED_CURRENCIES' };

/**
 * At most 1,000,000.00 per unit: with `MAX_LINES` and `MAX_QUANTITY`, every subtotal stays a safe
 * integer.
 */
const MAX_UNIT_CENTS = 100_000_000;
const CURRENCY = /^[A-Z]{3}$/;

/**
 * A copy of a price the domain can add up, or `null`. A broken adapter must not misprice a cart,
 * so this fails closed, and it reads each field once: a getter cannot answer twice.
 */
function priceFrom(value: unknown): Price | null {
  if (typeof value !== 'object' || value === null) return null;
  let fields: Record<string, unknown>;
  try {
    const { sku, name, unitCents, currency } = value as Record<string, unknown>;
    fields = { sku, name, unitCents, currency };
  } catch {
    return null;
  }
  const { sku, name, unitCents, currency } = fields;
  if (
    typeof sku !== 'string' ||
    typeof name !== 'string' ||
    !Number.isInteger(unitCents) ||
    (unitCents as number) < 0 ||
    (unitCents as number) > MAX_UNIT_CENTS ||
    typeof currency !== 'string' ||
    !CURRENCY.test(currency)
  ) {
    return null;
  }
  return { sku, name, unitCents: unitCents as number, currency };
}

/**
 * Prices the lines with what the price list answered. A line without exactly one valid price is
 * unavailable: it stays out of the subtotal, and the caller decides what to show.
 */
export function quote(
  lines: readonly CartLine[],
  prices: readonly Price[],
): Result<Quote, QuoteError> {
  const bySku = new Map<string, Price | null>();
  for (const answered of prices) {
    const price = priceFrom(answered);
    if (price === null) continue;
    const known = bySku.get(price.sku);
    // Two different answers for one SKU: neither is trusted.
    if (known === undefined) bySku.set(price.sku, price);
    else if (known !== null && !samePrice(known, price)) bySku.set(price.sku, null);
  }
  const quoted: QuotedLine[] = [];
  const unavailable: string[] = [];
  for (const { sku, quantity } of lines) {
    const price = bySku.get(sku);
    if (price === undefined || price === null) {
      unavailable.push(sku);
      continue;
    }
    const { name, unitCents } = price;
    quoted.push({ sku, name, quantity, unitCents, lineCents: unitCents * quantity });
  }
  const currencies = new Set(quoted.map((line) => bySku.get(line.sku)?.currency));
  if (currencies.size > 1) return { ok: false, error: { code: 'MIXED_CURRENCIES' } };
  const [currency] = currencies;
  return {
    ok: true,
    value: {
      lines: quoted,
      unavailable,
      itemCount: quoted.reduce((sum, line) => sum + line.quantity, 0),
      subtotalCents: quoted.reduce((sum, line) => sum + line.lineCents, 0),
      currency: currency ?? null,
    },
  };
}

const samePrice = (a: Price, b: Price) =>
  a.name === b.name && a.unitCents === b.unitCents && a.currency === b.currency;
