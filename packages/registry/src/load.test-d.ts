import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import type { ExampleRegistry } from './blocks';
import type { hero } from './blocks/hero';
import type { Product, ProductCatalog, productGrid } from './blocks/product-grid';
import { defineBlock } from './define-block';
import type { HasLoader, LoadContext, LoadedDataOf } from './types';

describe('block loaders are typed from the schema', () => {
  it('types the loader props as the schema output', () => {
    defineBlock({
      type: 'note',
      version: 1,
      schema: z.object({ text: z.string(), size: z.number().default(1) }),
      load: async (props) => {
        expectTypeOf(props).toEqualTypeOf<{ text: string; size: number }>();
        return props.text.length;
      },
      cache: { tags: (props) => [props.text], life: 'days' },
    });
  });

  it('rejects a cache life that is not a profile', () => {
    defineBlock({
      type: 'note',
      version: 1,
      schema: z.object({ text: z.string() }),
      load: async () => 1,
      // @ts-expect-error `forever` is not a cache life profile
      cache: { tags: () => [], life: 'forever' },
    });
  });

  it('infers the loaded data, and never for a block without a loader', () => {
    expectTypeOf<HasLoader<typeof productGrid>>().toEqualTypeOf<true>();
    expectTypeOf<HasLoader<typeof hero>>().toEqualTypeOf<false>();
    expectTypeOf<LoadedDataOf<typeof productGrid>>().toEqualTypeOf<{
      products: Product[];
      missing: string[];
    }>();
    expectTypeOf<LoadedDataOf<typeof hero>>().toEqualTypeOf<never>();
  });

  it('derives the context the app must supply from every loader in the registry', () => {
    expectTypeOf<LoadContext<ExampleRegistry>>().toEqualTypeOf<{
      readonly catalog: ProductCatalog;
    }>();
  });
});
