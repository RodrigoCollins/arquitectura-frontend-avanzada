import { catalogWebhook } from '../../../cache/catalog-webhook';
import { expire } from '../../../cache/next-cache';

/**
 * The catalog calls this when products change: `POST {"skus": [...]}` with
 * `Authorization: Bearer <CATALOG_WEBHOOK_SECRET>`. A Route Handler cannot read its own write,
 * so the tags expire in the background (`catalogChanged` in INVALIDATIONS).
 */
export async function POST(request: Request): Promise<Response> {
  const handle = catalogWebhook({
    secret: process.env['CATALOG_WEBHOOK_SECRET'],
    invalidate: (tag) => expire('catalogChanged', tag),
  });
  return handle(request);
}
