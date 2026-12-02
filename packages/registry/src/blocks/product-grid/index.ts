import { z } from 'zod';
import { defineBlock } from '../../define-block';
import type { Product, ProductCatalog } from './catalog';

export type { Product, ProductCatalog } from './catalog';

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
  // Behaviour, not schema: adding a loader leaves every stored document of v1 valid.
  load: async (props, context: { readonly catalog: ProductCatalog }) => {
    const found = new Map(
      (await context.catalog.getProducts(props.productIds)).map((product) => [product.id, product]),
    );
    const products: Product[] = [];
    const missing: string[] = [];
    for (const id of props.productIds) {
      const product = found.get(id);
      if (product === undefined) missing.push(id);
      else products.push(product);
    }
    return { products, missing };
  },
  cache: {
    tags: (props) => props.productIds.map((id) => `product:${id}`),
    life: 'hours',
  },
});
