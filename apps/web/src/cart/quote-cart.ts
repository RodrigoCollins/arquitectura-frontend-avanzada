import { type CartPricing, MAX_LINES, MAX_QUANTITY } from '@afa/cart';
import { anyone, defineServerFunction, fail, ok } from '@afa/server-functions';
import { z } from 'zod';
import type { EditorPrincipal } from '../server-functions/policies';

/**
 * The lines a browser cart sends. The schema bounds the size before any work (the domain's own
 * limits, imported, never copied); the domain then checks its rules again (`linesFrom`): SKU
 * pattern, one line per SKU. Prices are not input: the server reads its own.
 */
export const quoteCartInput = z.object({
  lines: z
    .array(
      z.object({
        sku: z.string().max(32),
        quantity: z.number().int().min(1).max(MAX_QUANTITY),
      }),
    )
    .max(MAX_LINES),
});

/** The cart domain in the Next.js server: a quote of a browser's cart with the server's prices. */
export function quoteCartFunction(pricing: CartPricing) {
  return defineServerFunction({
    name: 'quoteCart',
    input: quoteCartInput,
    policy: anyone<EditorPrincipal>(),
    handler: async ({ lines }) => {
      const quoted = await pricing.quote(lines);
      return quoted.ok ? ok(quoted.value) : fail(quoted.error);
    },
  });
}
