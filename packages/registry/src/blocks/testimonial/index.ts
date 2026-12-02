import { z } from 'zod';
import { defineBlock } from '../../define-block';

/** v1 stored the author as one string. Published: never edit it, add a version instead. */
export const testimonialV1Schema = z.object({
  quote: z.string().min(1).max(500),
  author: z.string().min(1).max(80),
});

export const testimonialV1 = defineBlock({
  type: 'testimonial',
  version: 1,
  schema: testimonialV1Schema,
});

/** v2 splits the author so the role can be styled and translated on its own. */
export const testimonialV2Schema = z.object({
  quote: z.string().min(1).max(500),
  author: z.object({
    name: z.string().min(1).max(80),
    role: z.string().min(1).max(80).optional(),
  }),
});

export const testimonial = defineBlock({
  type: 'testimonial',
  version: 2,
  schema: testimonialV2Schema,
  description: 'A customer quote with the name and, optionally, the role of its author.',
  migrate: {
    from: testimonialV1,
    up: (previous) => ({ quote: previous.quote, author: { name: previous.author } }),
  },
  component: (props) =>
    `"${props.quote}" (${[props.author.name, props.author.role].filter(Boolean).join(', ')})`,
});
