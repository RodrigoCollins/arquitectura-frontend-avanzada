import { defineBlock } from '@afa/registry';
import { z } from 'zod';

export const reviewsSummarySchema = z.object({
  title: z.string().min(1).max(80),
  // One decimal, as the view shows it: a stored 4.25 is a rounding someone else did.
  average: z.number().min(1).max(5).multipleOf(0.1),
  count: z.number().int().min(1).max(1_000_000),
  highlights: z
    .array(
      z.object({
        quote: z.string().min(1).max(240),
        author: z.string().min(1).max(80),
      }),
    )
    .max(3)
    .default([]),
});

/** Owned by the reviews team and deployed with their remote: the host never imports this file. */
export const reviewsSummary = defineBlock({
  type: 'reviews-summary',
  version: 1,
  schema: reviewsSummarySchema,
  description:
    'Customer reviews of a product at a glance: the average rating from 1 to 5 with one decimal, how many reviews it averages, and up to three short quotes.',
});
