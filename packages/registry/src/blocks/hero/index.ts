import { z } from 'zod';
import { defineBlock } from '../../define-block';

export const heroSchema = z.object({
  title: z.string().min(1).max(120),
  subtitle: z.string().max(240).optional(),
  cta: z
    .object({
      label: z.string().min(1).max(40),
      href: z.url({ protocol: /^https?$/ }),
    })
    .optional(),
});

export const hero = defineBlock({
  type: 'hero',
  version: 1,
  schema: heroSchema,
  description:
    'Top-of-page banner: a title, an optional subtitle and an optional call to action link.',
  // Framework-free on purpose: the React view lives in packages/blocks-react (chapter 3).
  component: (props) => [props.title, props.subtitle, props.cta?.label].filter(Boolean).join(' | '),
});
