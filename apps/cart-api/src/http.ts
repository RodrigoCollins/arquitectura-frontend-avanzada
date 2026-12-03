import type { CartCommands, CartPricing, CommandError, QuoteError } from '@afa/cart';

/** What the handler needs: the domain's use cases, and how this runtime names and logs a failure. */
export interface CartApi {
  readonly commands: CartCommands;
  readonly pricing: CartPricing;
  readonly errorId: () => string;
  /** Logs an internal failure with the id the client was given. The client never sees the error. */
  readonly report: (errorId: string, error: unknown) => void;
}

/** A cart command is a few dozen bytes; anything much larger is not one. */
export const MAX_BODY_BYTES = 1024;

/** The status of each domain error. A code without one is a type error here. */
const STATUS: Record<CommandError['code'] | QuoteError['code'], number> = {
  INVALID_CART_ID: 400,
  INVALID_SKU: 400,
  INVALID_QUANTITY: 400,
  INVALID_LINES: 400,
  DUPLICATE_SKU: 400,
  NOT_IN_CART: 404,
  CONFLICT: 409,
  CART_FULL: 422,
  QUANTITY_LIMIT: 422,
  MIXED_CURRENCIES: 422,
};

const answer = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { 'cache-control': 'no-store', ...headers } });

const refuse = (status: number, code: string, headers: Record<string, string> = {}) =>
  answer(status, { error: { code } }, headers);

type Outcome =
  | { readonly ok: true; readonly value: unknown }
  | {
      readonly ok: false;
      readonly error: { readonly code: CommandError['code'] | QuoteError['code'] };
    };

const respond = (result: Outcome) =>
  result.ok
    ? answer(200, { cart: result.value })
    : answer(STATUS[result.error.code], { error: result.error });

/**
 * The body as one JSON object, read up to `MAX_BODY_BYTES`: the length header can be absent or
 * lie, so the stream is counted as it arrives and dropped once it passes the limit.
 */
async function bodyOf(request: Request): Promise<Record<string, unknown> | Response> {
  // JSON is UTF-8 (RFC 8259); a body that says it is another charset would be misread.
  const [type, ...parameters] = (request.headers.get('content-type') ?? '')
    .split(';')
    .map((part) => part.trim().toLowerCase());
  const charset = parameters.find((part) => part.startsWith('charset='))?.slice('charset='.length);
  if (type !== 'application/json' || (charset !== undefined && charset !== 'utf-8')) {
    return refuse(415, 'UNSUPPORTED_MEDIA_TYPE');
  }
  const chunks: Uint8Array[] = [];
  let size = 0;
  if (request.body !== null) {
    const reader = request.body.getReader();
    for (let read = await reader.read(); !read.done; read = await reader.read()) {
      size += read.value.byteLength;
      if (size > MAX_BODY_BYTES) {
        // A stream that fails to cancel must not turn a 413 into a 500.
        await reader.cancel().catch(() => undefined);
        return refuse(413, 'BODY_TOO_LARGE');
      }
      chunks.push(read.value);
    }
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  let body: unknown;
  try {
    body = JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return refuse(400, 'INVALID_JSON');
  }
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    return refuse(400, 'INVALID_BODY');
  }
  return body as Record<string, unknown>;
}

/**
 * The cart domain over HTTP, for clients that are not the web app (a mobile app, a partner):
 *
 * - `GET /carts/:id`: the cart and its quote.
 * - `POST /carts/:id/items` with `{ sku, quantity }`: adds.
 * - `PUT /carts/:id/items/:sku` with `{ quantity }`: sets (0 removes).
 * - `DELETE /carts/:id/items/:sku`: removes.
 *
 * Path segments are not decoded: a valid id or SKU never needs escaping, so an escaped one is
 * refused by the domain as it arrives. Never throws; a failing port is a 500 with an error id.
 */
export async function handleCartRequest(request: Request, api: CartApi): Promise<Response> {
  try {
    return await route(request, api);
  } catch (error) {
    let errorId = 'unavailable';
    try {
      errorId = api.errorId();
      api.report(errorId, error);
    } catch {
      // Observability must never change the answer.
    }
    return answer(500, { error: { code: 'INTERNAL', errorId } });
  }
}

async function route(request: Request, { commands, pricing }: CartApi): Promise<Response> {
  const [root, collection, id, items, sku, ...rest] = new URL(request.url).pathname.split('/');
  if (root !== '' || collection !== 'carts' || id === undefined || rest.length > 0) {
    return refuse(404, 'NOT_FOUND');
  }
  const method = request.method;

  if (items === undefined) {
    if (method !== 'GET') return refuse(405, 'METHOD_NOT_ALLOWED', { allow: 'GET' });
    const cart = await commands.get(id);
    if (!cart.ok) return respond(cart);
    const quote = await pricing.quote(cart.value.lines);
    if (!quote.ok) return respond(quote);
    return answer(200, { cart: cart.value, quote: quote.value });
  }
  if (items !== 'items') return refuse(404, 'NOT_FOUND');

  if (sku === undefined) {
    if (method !== 'POST') return refuse(405, 'METHOD_NOT_ALLOWED', { allow: 'POST' });
    const body = await bodyOf(request);
    if (body instanceof Response) return body;
    // Not checked here on purpose: the domain checks each value it receives (`isSku`, the
    // quantity range) whatever its type, so the casts only satisfy the signature.
    return respond(await commands.add(id, body['sku'] as string, body['quantity'] as number));
  }
  if (method === 'PUT') {
    const body = await bodyOf(request);
    if (body instanceof Response) return body;
    return respond(await commands.setQuantity(id, sku, body['quantity'] as number));
  }
  if (method === 'DELETE') return respond(await commands.remove(id, sku));
  return refuse(405, 'METHOD_NOT_ALLOWED', { allow: 'PUT, DELETE' });
}
