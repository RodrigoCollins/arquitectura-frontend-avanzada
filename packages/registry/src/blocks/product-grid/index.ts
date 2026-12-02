import { z } from 'zod';
import { defineBlock } from '../../define-block';

export const productGridSchema = z.object({
  title: z.string().max(120).optional(),
  /** Optional in a stored document, always present in the props: `default` splits input and output. */
  columns: z.union([z.literal(2), z.literal(3), z.literal(4)]).default(3),
  productIds: z
    .array(z.string().regex(/^[A-Z0-9-]{3,32}$/))
    .min(1)
    .max(24),
});

export const productGrid = defineBlock({
  type: 'product-grid',
  version: 1,
  schema: productGridSchema,
  description: 'A grid of products picked by id, in 2, 3 or 4 columns (3 when omitted).',
  component: (props) => `${props.columns} columns: ${props.productIds.join(', ')}`,
});
