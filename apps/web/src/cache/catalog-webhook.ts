import { z } from 'zod';
import { isPreviewSecret } from '../preview/secret';
import { type TagOf, tags } from './tags';

/** A product id, as the product grid's schema accepts it: the tag stays far under 256 characters. */
const PRODUCT_ID = /^[A-Z0-9-]{3,32}$/;
/** One call names at most 100 products: a batch, not a dump of the catalog. */
const MAX_SKUS = 100;
export const MAX_BODY_BYTES = 16_384;

const catalogChangedInput = z.strictObject({
  skus: z.array(z.string().regex(PRODUCT_ID)).min(1).max(MAX_SKUS),
});

/** The body as text, or null past `max` bytes: read in chunks, so a large body is never held. */
async function readBody(request: Request, max: number): Promise<string | null> {
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > max || request.body === null) return declared > max ? null : '';
  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  return new TextDecoder().decode(Buffer.concat(chunks));
}

const json = (body: unknown, status: number) => Response.json(body, { status });

/**
 * The catalog's webhook: `POST { "skus": [...] }` with `Authorization: Bearer <secret>` when
 * products change. It expires `product:<sku>` for each one in the background
 * (`revalidateTag(tag, 'max')`): the next visitor still gets the old grid while a fresh one is
 * made, and every entry that read the product, in any block of any page, is remade. A Route
 * Handler is a public endpoint: without a configured secret it does not exist (404), and it reads
 * a bounded body, validated before any tag is touched.
 */
export function catalogWebhook({
  secret,
  invalidate,
}: {
  readonly secret: string | undefined;
  readonly invalidate: (tag: TagOf<'product'>) => void;
}) {
  return async (request: Request): Promise<Response> => {
    if (secret === undefined || secret === '') return new Response('Not found', { status: 404 });
    // The scheme is case-insensitive in HTTP (RFC 9110, 11.1); the token is compared as sent.
    const [scheme, token = null] = (request.headers.get('authorization') ?? '').split(' ', 2);
    if (scheme?.toLowerCase() !== 'bearer') return json({ error: 'UNAUTHENTICATED' }, 401);
    // The preview's comparison: both sides hashed, constant time whatever the guess.
    if (!isPreviewSecret(token, secret)) return json({ error: 'UNAUTHENTICATED' }, 401);
    let text: string | null;
    try {
      text = await readBody(request, MAX_BODY_BYTES);
    } catch {
      // The connection failed halfway: nothing was read, nothing expires.
      return json({ error: 'INVALID_INPUT' }, 400);
    }
    if (text === null) return json({ error: 'TOO_LARGE' }, 413);
    let body: unknown;
    try {
      body = JSON.parse(text);
    } catch {
      return json({ error: 'INVALID_INPUT' }, 400);
    }
    const parsed = catalogChangedInput.safeParse(body);
    if (!parsed.success) return json({ error: 'INVALID_INPUT' }, 400);
    const expired = [...new Set(parsed.data.skus)].map(tags.product);
    for (const tag of expired) invalidate(tag);
    return json({ expired }, 200);
  };
}
