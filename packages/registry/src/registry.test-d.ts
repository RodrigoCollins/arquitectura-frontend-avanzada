import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import { type ExampleRegistry, exampleRegistry } from './blocks';
import type { hero, heroSchema } from './blocks/hero';
import type { productGrid } from './blocks/product-grid';
import { type testimonial, testimonialV1, testimonialV2Schema } from './blocks/testimonial';
import { defineBlock, type Prev } from './define-block';
import type { FallbackBlock } from './registry';
import type { BlockDocument, PageDocument, ResolvedBlock } from './types';

type Component<D> = D extends { readonly component?: infer C } ? NonNullable<C> : never;

describe('props are the schema output', () => {
  it('types the component props as InferOutput of the schema', () => {
    expectTypeOf<Parameters<Component<typeof hero>>[0]>().toEqualTypeOf<
      z.output<typeof heroSchema>
    >();
    expectTypeOf<Parameters<Component<typeof testimonial>>[0]>().toEqualTypeOf<
      z.output<typeof testimonialV2Schema>
    >();
  });

  it('applies defaults: the component sees `columns`, the stored document may omit it', () => {
    expectTypeOf<Parameters<Component<typeof productGrid>>[0]['columns']>().toEqualTypeOf<
      2 | 3 | 4
    >();
    type StoredGrid = Extract<BlockDocument<ExampleRegistry>, { type: 'product-grid' }>;
    expectTypeOf<StoredGrid['props']['columns']>().toEqualTypeOf<2 | 3 | 4 | undefined>();
  });

  it('rejects a component that expects other props', () => {
    defineBlock({
      type: 'wrong',
      version: 1,
      schema: z.object({ title: z.string() }),
      // @ts-expect-error `heading` is not in the schema output
      component: (props: { heading: string }) => props.heading,
    });
  });
});

describe('PageDocument is a discriminated union derived from the registry', () => {
  it('has one member per type and version', () => {
    expectTypeOf<BlockDocument<ExampleRegistry>['type']>().toEqualTypeOf<
      'hero' | 'product-grid' | 'testimonial'
    >();
    type Stored = Extract<BlockDocument<ExampleRegistry>, { type: 'testimonial' }>;
    expectTypeOf<Stored['version']>().toEqualTypeOf<1 | 2>();
    expectTypeOf<PageDocument<ExampleRegistry>['blocks'][number]>().toEqualTypeOf<
      BlockDocument<ExampleRegistry>
    >();
  });

  it('narrows the props by type, then by version', () => {
    const describeBlock = (block: BlockDocument<ExampleRegistry>): string => {
      switch (block.type) {
        case 'hero':
          expectTypeOf(block.props.title).toEqualTypeOf<string>();
          return block.props.title;
        case 'product-grid':
          return block.props.productIds.join();
        case 'testimonial':
          if (block.version === 1) {
            expectTypeOf(block.props.author).toEqualTypeOf<string>();
            return block.props.author;
          }
          expectTypeOf(block.version).toEqualTypeOf<2>();
          return block.props.author.name;
      }
    };
    expectTypeOf(describeBlock).returns.toEqualTypeOf<string>();
  });

  it('rejects a document with props of another version', () => {
    const page: PageDocument<ExampleRegistry> = {
      blocks: [
        { type: 'testimonial', version: 1, props: { quote: 'a', author: 'b' } },
        // @ts-expect-error v2 stores the author as an object
        { type: 'testimonial', version: 2, props: { quote: 'a', author: 'b' } },
        // @ts-expect-error there is no carousel block
        { type: 'carousel', version: 1, props: {} },
      ],
    };
    expectTypeOf(page).toEqualTypeOf<PageDocument<ExampleRegistry>>();
  });
});

describe('resolved blocks are always the latest version', () => {
  it('maps each type to its latest version and output props', () => {
    type Resolved = ResolvedBlock<ExampleRegistry>;
    expectTypeOf<Extract<Resolved, { type: 'testimonial' }>['version']>().toEqualTypeOf<2>();
    expectTypeOf<Extract<Resolved, { type: 'testimonial' }>['props']>().toEqualTypeOf<
      z.output<typeof testimonialV2Schema>
    >();
  });

  it('types resolveBlock as the latest block or the fallback', async () => {
    const result = await exampleRegistry.resolveBlock({});
    if (result.ok) {
      expectTypeOf(result.value).toEqualTypeOf<ResolvedBlock<ExampleRegistry>>();
      expectTypeOf(result.migratedFrom).toEqualTypeOf<number | null>();
    } else {
      expectTypeOf(result.error).toEqualTypeOf<FallbackBlock>();
    }
  });
});

describe('migrations are type-checked', () => {
  it('computes the previous version', () => {
    expectTypeOf<Prev<3>>().toEqualTypeOf<2>();
    expectTypeOf<Prev<1>>().toEqualTypeOf<0>();
    expectTypeOf<Prev<number>>().toEqualTypeOf<number>();
  });

  it('types `up` from the previous output to the next input', () => {
    type Up = Parameters<
      typeof defineBlock<'testimonial', 2, typeof testimonialV2Schema, typeof testimonialV1>
    >[0];
    expectTypeOf<Parameters<NonNullable<Up['migrate']>['up']>[0]>().toEqualTypeOf<{
      quote: string;
      author: string;
    }>();
  });

  it('rejects a migration that returns the wrong shape', () => {
    defineBlock({
      type: 'testimonial',
      version: 2,
      schema: testimonialV2Schema,
      migrate: {
        from: testimonialV1,
        // @ts-expect-error v2 needs `author` as an object
        up: (previous) => ({ quote: previous.quote, author: previous.author }),
      },
    });
  });

  it('rejects a migration that skips a version', () => {
    defineBlock({
      type: 'testimonial',
      version: 3,
      schema: testimonialV2Schema,
      // @ts-expect-error v3 must migrate from v2, not v1
      migrate: { from: testimonialV1, up: (previous) => ({ ...previous, author: { name: '' } }) },
    });
  });

  it('rejects a migration from another block type', () => {
    defineBlock({
      type: 'quote',
      version: 2,
      schema: testimonialV2Schema,
      // @ts-expect-error a quote cannot migrate from a testimonial
      migrate: { from: testimonialV1, up: (previous) => ({ ...previous, author: { name: '' } }) },
    });
  });
});
