/**
 * The cart domain: values and rules, no runtime. Nothing here knows where a cart is stored, how a
 * request arrived or which runtime runs it (Next.js, a browser, an edge worker, a test); the ports
 * say what the domain needs from outside (`ports.ts`).
 */

/** A cart id is opaque: a UUID a device generates, or `guest` in a browser. */
const CART_ID = /^[A-Za-z0-9_-]{1,64}$/;
/** A SKU as the catalog writes it (`KETTLE-1`). The product grid accepts the same ids. */
const SKU = /^[A-Z0-9-]{3,32}$/;

/** At most this many lines: a cart is a list a person reads, not a bulk order. */
export const MAX_LINES = 20;
/** At most this many units of one SKU. */
export const MAX_QUANTITY = 99;

/*
 * The data of the domain is declared with type aliases, not interfaces: an alias has an implicit
 * index signature, so its values fit a plain-data type such as the output of a server function.
 */

export type CartLine = {
  readonly sku: string;
  readonly quantity: number;
};

export type Cart = {
  readonly id: string;
  /** 0 for a cart never stored; the repository sets it on each save. */
  readonly version: number;
  readonly lines: readonly CartLine[];
};

export type CartError =
  | { readonly code: 'INVALID_CART_ID' }
  | { readonly code: 'INVALID_SKU' }
  | { readonly code: 'INVALID_QUANTITY'; readonly max: number }
  | { readonly code: 'QUANTITY_LIMIT'; readonly max: number }
  | { readonly code: 'CART_FULL'; readonly max: number }
  | { readonly code: 'NOT_IN_CART' }
  | { readonly code: 'DUPLICATE_SKU' }
  | { readonly code: 'INVALID_LINES' };

/**
 * A value or an error, as data. Structurally the same as `Result` of `@afa/server-functions`;
 * declared again so the domain depends on nothing.
 */
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E };

const ok = <T>(value: T): { readonly ok: true; readonly value: T } => ({ ok: true, value });
const fail = <const E>(error: E): { readonly ok: false; readonly error: E } => ({
  ok: false,
  error,
});

export function isCartId(value: unknown): value is string {
  return typeof value === 'string' && CART_ID.test(value);
}

export function isSku(value: unknown): value is string {
  return typeof value === 'string' && SKU.test(value);
}

const isQuantity = (value: unknown): value is number =>
  Number.isInteger(value) && (value as number) >= 1 && (value as number) <= MAX_QUANTITY;

const line = (sku: string, quantity: number): CartLine => Object.freeze({ sku, quantity });

/** A cart with these values, frozen with its lines: no caller can change it in place. */
export function cartOf(id: string, version: number, lines: readonly CartLine[]): Cart {
  return Object.freeze({
    id,
    version,
    lines: Object.freeze(lines.map(({ sku, quantity }) => line(sku, quantity))),
  });
}

/**
 * The version a save writes over `stored`. It throws past the largest safe integer instead of
 * writing a version that no adapter could read back as one (a record edited by hand can get
 * there): a failing port, not a cart that silently disappears.
 */
export function nextVersion(stored: number): number {
  if (stored >= Number.MAX_SAFE_INTEGER) throw new RangeError('cart version overflow');
  return stored + 1;
}

export function emptyCart(id: string): Cart {
  return cartOf(id, 0, []);
}

/** Adds `quantity` units of `sku`: a new line, or more of the line the cart has. */
export function addItem(cart: Cart, sku: string, quantity: number): Result<Cart, CartError> {
  if (!isSku(sku)) return fail({ code: 'INVALID_SKU' });
  if (!isQuantity(quantity)) return fail({ code: 'INVALID_QUANTITY', max: MAX_QUANTITY });
  const index = cart.lines.findIndex((current) => current.sku === sku);
  if (index === -1) {
    if (cart.lines.length >= MAX_LINES) return fail({ code: 'CART_FULL', max: MAX_LINES });
    return ok(cartOf(cart.id, cart.version, [...cart.lines, line(sku, quantity)]));
  }
  const total = (cart.lines[index]?.quantity ?? 0) + quantity;
  if (total > MAX_QUANTITY) return fail({ code: 'QUANTITY_LIMIT', max: MAX_QUANTITY });
  return ok(cartOf(cart.id, cart.version, cart.lines.with(index, line(sku, total))));
}

/** Sets the quantity of a line the cart has; 0 removes it. */
export function setQuantity(cart: Cart, sku: string, quantity: number): Result<Cart, CartError> {
  if (!isSku(sku)) return fail({ code: 'INVALID_SKU' });
  if (quantity !== 0 && !isQuantity(quantity)) {
    return fail({ code: 'INVALID_QUANTITY', max: MAX_QUANTITY });
  }
  const index = cart.lines.findIndex((current) => current.sku === sku);
  if (index === -1) return fail({ code: 'NOT_IN_CART' });
  const lines =
    quantity === 0 ? cart.lines.toSpliced(index, 1) : cart.lines.with(index, line(sku, quantity));
  return ok(cartOf(cart.id, cart.version, lines));
}

export function removeItem(cart: Cart, sku: string): Result<Cart, CartError> {
  return setQuantity(cart, sku, 0);
}

/** The units in the cart, over every line. */
export function itemCount(cart: Pick<Cart, 'lines'>): number {
  return cart.lines.reduce((sum, current) => sum + current.quantity, 0);
}

/**
 * Lines from data the domain did not write: a request body, a browser's storage, a stored record.
 * Every read is guarded, so a getter or a proxy trap that throws is `INVALID_LINES`, never an
 * exception; keys the line does not declare are left out.
 */
export function linesFrom(raw: unknown): Result<readonly CartLine[], CartError> {
  const lines: CartLine[] = [];
  try {
    if (!Array.isArray(raw)) return fail({ code: 'INVALID_LINES' });
    const length: number = raw.length;
    if (length > MAX_LINES) return fail({ code: 'INVALID_LINES' });
    // By index, never `for…of`: an array's own `Symbol.iterator` could yield past the limit.
    for (let index = 0; index < length; index += 1) {
      const item: unknown = raw[index];
      if (typeof item !== 'object' || item === null) return fail({ code: 'INVALID_LINES' });
      const { sku, quantity } = item as { sku?: unknown; quantity?: unknown };
      if (!isSku(sku) || !isQuantity(quantity)) return fail({ code: 'INVALID_LINES' });
      if (lines.some((current) => current.sku === sku)) return fail({ code: 'DUPLICATE_SKU' });
      lines.push(line(sku, quantity));
    }
  } catch {
    return fail({ code: 'INVALID_LINES' });
  }
  return ok(Object.freeze(lines));
}
