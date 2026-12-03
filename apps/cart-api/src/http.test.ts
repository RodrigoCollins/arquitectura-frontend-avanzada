import {
  cartCommands,
  cartPricing,
  MAX_LINES,
  memoryCartRepository,
  staticPriceList,
} from '@afa/cart';
import { describe, expect, it, vi } from 'vitest';
import { type CartApi, handleCartRequest, MAX_BODY_BYTES } from './http';

const mug = { sku: 'MUG-2', name: 'Enamel mug', unitCents: 1450, currency: 'EUR' };

/** The composition of the tests: the same handler, with in-memory adapters. */
function api(overrides: Partial<CartApi> = {}): CartApi {
  return {
    commands: cartCommands({ carts: memoryCartRepository() }),
    pricing: cartPricing({ prices: staticPriceList([mug]) }),
    errorId: () => 'err-1',
    report: vi.fn(),
    ...overrides,
  };
}

const json = (method: string, path: string, body?: unknown, headers: Record<string, string> = {}) =>
  new Request(`https://cart.example${path}`, {
    method,
    headers: { 'content-type': 'application/json', ...headers },
    ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }),
  });

interface Answered {
  readonly cart: { readonly lines: unknown };
  readonly quote: unknown;
  readonly error: { readonly code: string };
}

async function send(cart: CartApi, request: Request) {
  const response = await handleCartRequest(request, cart);
  // Read as every shape the handler answers; each test expects the fields of its own case.
  const body = (await response.json()) as Answered;
  return { status: response.status, headers: response.headers, body };
}

describe('handleCartRequest: the cart domain over HTTP', () => {
  it('adds an item and answers the cart, uncached', async () => {
    const response = await send(
      api(),
      json('POST', '/carts/c-1/items', { sku: 'MUG-2', quantity: 2 }),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get('cache-control')).toBe('no-store');
    expect(response.body).toEqual({
      cart: { id: 'c-1', version: 1, lines: [{ sku: 'MUG-2', quantity: 2 }] },
    });
  });

  it('answers a cart with its quote, priced at the edge', async () => {
    const cart = api();
    await send(cart, json('POST', '/carts/c-1/items', { sku: 'MUG-2', quantity: 2 }));
    const response = await send(cart, new Request('https://cart.example/carts/c-1'));
    expect(response.status).toBe(200);
    expect(response.body.quote).toMatchObject({ subtotalCents: 2900, currency: 'EUR' });
  });

  it('sets a quantity and removes a line', async () => {
    const cart = api();
    await send(cart, json('POST', '/carts/c-1/items', { sku: 'MUG-2', quantity: 2 }));
    const set = await send(cart, json('PUT', '/carts/c-1/items/MUG-2', { quantity: 5 }));
    expect(set.body.cart.lines).toEqual([{ sku: 'MUG-2', quantity: 5 }]);
    const removed = await send(
      cart,
      new Request('https://cart.example/carts/c-1/items/MUG-2', { method: 'DELETE' }),
    );
    expect(removed.body.cart.lines).toEqual([]);
  });

  it('answers each domain error with its code and a status', async () => {
    const cart = api();
    const cases: [Request, number, string][] = [
      [json('POST', '/carts/c-1/items', { sku: 'mug', quantity: 1 }), 400, 'INVALID_SKU'],
      [json('POST', '/carts/c-1/items', { sku: 'MUG-2', quantity: 0 }), 400, 'INVALID_QUANTITY'],
      [json('PUT', '/carts/c-1/items/PAN-3', { quantity: 1 }), 404, 'NOT_IN_CART'],
      [new Request('https://cart.example/carts/c%2F1'), 400, 'INVALID_CART_ID'],
    ];
    for (const [request, status, code] of cases) {
      const response = await send(cart, request);
      expect([response.status, response.body.error.code], request.url).toEqual([status, code]);
    }
    for (let index = 0; index < MAX_LINES; index += 1) {
      await send(cart, json('POST', '/carts/c-2/items', { sku: `SKU-${index}`, quantity: 1 }));
    }
    const full = await send(cart, json('POST', '/carts/c-2/items', { sku: 'MUG-2', quantity: 1 }));
    // One error shape for every refusal: `{ error }`, domain codes and HTTP ones alike.
    expect([full.status, full.body]).toEqual([
      422,
      { error: { code: 'CART_FULL', max: MAX_LINES } },
    ]);
  });

  it('refuses a body it should not read', async () => {
    const cart = api();
    const cases: [Request, number, string][] = [
      [json('POST', '/carts/c-1/items', '{"sku":'), 400, 'INVALID_JSON'],
      [json('POST', '/carts/c-1/items', '"MUG-2"'), 400, 'INVALID_BODY'],
      [
        json(
          'POST',
          '/carts/c-1/items',
          { sku: 'MUG-2', quantity: 1 },
          { 'content-type': 'text/plain' },
        ),
        415,
        'UNSUPPORTED_MEDIA_TYPE',
      ],
      [
        json('POST', '/carts/c-1/items', { sku: 'MUG-2', padding: 'x'.repeat(MAX_BODY_BYTES) }),
        413,
        'BODY_TOO_LARGE',
      ],
    ];
    for (const [request, status, code] of cases) {
      const response = await send(cart, request);
      expect([response.status, response.body.error.code]).toEqual([status, code]);
    }
  });

  it('refuses a JSON body in a charset other than UTF-8, which it would misread', async () => {
    const response = await send(
      api(),
      json(
        'POST',
        '/carts/c-1/items',
        { sku: 'MUG-2', quantity: 1 },
        {
          'content-type': 'application/json; charset=utf-16',
        },
      ),
    );
    expect([response.status, response.body.error.code]).toEqual([415, 'UNSUPPORTED_MEDIA_TYPE']);
    const utf8 = await send(
      api(),
      json(
        'POST',
        '/carts/c-1/items',
        { sku: 'MUG-2', quantity: 1 },
        {
          'content-type': 'application/json; charset=UTF-8',
        },
      ),
    );
    expect(utf8.status).toBe(200);
  });

  it('answers 404 for a path it does not serve and 405, with Allow, for a method', async () => {
    const cart = api();
    const missing = await send(cart, new Request('https://cart.example/admin'));
    expect([missing.status, missing.body.error.code]).toEqual([404, 'NOT_FOUND']);
    const method = await send(
      cart,
      new Request('https://cart.example/carts/c-1', { method: 'DELETE' }),
    );
    expect([method.status, method.headers.get('allow')]).toEqual([405, 'GET']);
  });

  it('answers INTERNAL with an id when a port fails, and reports the error on the side', async () => {
    const report = vi.fn();
    const failing = api({
      report,
      commands: cartCommands({
        carts: {
          load: async () => {
            throw new Error('kv token tok_123 expired');
          },
          save: async () => ({ status: 'conflict' }),
        },
      }),
    });
    const response = await send(failing, new Request('https://cart.example/carts/c-1'));
    expect(response).toMatchObject({
      status: 500,
      body: { error: { code: 'INTERNAL', errorId: 'err-1' } },
    });
    expect(JSON.stringify(response.body)).not.toContain('tok_123');
    expect(report).toHaveBeenCalledExactlyOnceWith('err-1', expect.any(Error));
  });
});
