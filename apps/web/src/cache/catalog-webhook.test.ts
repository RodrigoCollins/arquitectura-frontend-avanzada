import { describe, expect, it, vi } from 'vitest';
import { catalogWebhook, MAX_BODY_BYTES } from './catalog-webhook';

const SECRET = 'catalog-secret';

const post = (body: unknown, token: string | null = SECRET, init: RequestInit = {}) =>
  new Request('https://shop.example/api/catalog-changed', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(token === null ? {} : { authorization: `Bearer ${token}` }),
    },
    body: typeof body === 'string' ? body : JSON.stringify(body),
    ...init,
  });

const webhook = ({ secret }: { secret: string | undefined } = { secret: SECRET }) => {
  const invalidate = vi.fn();
  return { invalidate, handle: catalogWebhook({ secret, invalidate }) };
};

describe('catalogWebhook', () => {
  it('expires the tag of each product that changed, once each, and says which', async () => {
    const { invalidate, handle } = webhook();
    const response = await handle(post({ skus: ['KETTLE-1', 'MUG-2', 'KETTLE-1'] }));
    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toEqual({
      expired: ['product:KETTLE-1', 'product:MUG-2'],
    });
    expect(invalidate.mock.calls).toEqual([['product:KETTLE-1'], ['product:MUG-2']]);
  });

  it.each([
    ['no', undefined],
    ['an empty', ''],
  ])('does not exist with %s secret: 404, as preview', async (_, secret) => {
    const { invalidate, handle } = webhook({ secret });
    expect((await handle(post({ skus: ['KETTLE-1'] }))).status).toBe(404);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('reads the scheme of the Authorization header in any case, as HTTP does', async () => {
    const { handle } = webhook();
    const request = new Request('https://shop.example/api/catalog-changed', {
      method: 'POST',
      headers: { authorization: `bearer ${SECRET}` },
      body: JSON.stringify({ skus: ['KETTLE-1'] }),
    });
    expect((await handle(request)).status).toBe(200);
  });

  it.each([
    ['no token', null],
    ['a wrong token', 'guess'],
  ])('is 401 with %s, and expires nothing', async (_, token) => {
    const { invalidate, handle } = webhook();
    expect((await handle(post({ skus: ['KETTLE-1'] }, token))).status).toBe(401);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it.each([
    ['not JSON', '{ skus:'],
    ['no skus', {}],
    ['an empty list', { skus: [] }],
    ['an id the catalog never uses', { skus: ['kettle 1'] }],
    ['an id that would pass the tag length', { skus: ['K'.repeat(300)] }],
    ['a key it does not know', { skus: ['KETTLE-1'], purge: 'everything' }],
    ['too many products for one call', { skus: Array.from({ length: 101 }, (_, i) => `SKU-${i}`) }],
  ])('is 400 for %s, and expires nothing', async (_, body) => {
    const { invalidate, handle } = webhook();
    const response = await handle(post(body));
    expect(response.status).toBe(400);
    await expect(response.json()).resolves.toEqual({ error: 'INVALID_INPUT' });
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('is 413 when the declared length is over the limit, without reading the body', async () => {
    const { invalidate, handle } = webhook();
    const request = post({ skus: ['KETTLE-1'] });
    request.headers.set('content-length', String(MAX_BODY_BYTES + 1));
    expect((await handle(request)).status).toBe(413);
    expect(request.bodyUsed).toBe(false);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('is 400 when the body stream fails halfway, not an unhandled error', async () => {
    const { invalidate, handle } = webhook();
    const body = new ReadableStream<Uint8Array>({
      pull(controller) {
        controller.error(new Error('connection reset'));
      },
    });
    const request = new Request('https://shop.example/api/catalog-changed', {
      method: 'POST',
      headers: { authorization: `Bearer ${SECRET}` },
      body,
      duplex: 'half',
    } as RequestInit);
    expect((await handle(request)).status).toBe(400);
    expect(invalidate).not.toHaveBeenCalled();
  });

  it('is 413 for a body over its limit, before reading it as JSON', async () => {
    const { invalidate, handle } = webhook();
    const big = JSON.stringify({ skus: ['KETTLE-1'], pad: 'x'.repeat(MAX_BODY_BYTES) });
    expect((await handle(post(big))).status).toBe(413);
    expect(invalidate).not.toHaveBeenCalled();
  });
});
