import type { ExampleRegistry } from '@afa/registry/blocks';
import { HeroView } from './hero';
import { ProductGridView } from './product-grid';
import { TestimonialView } from './testimonial';
import type { BlockViews } from './views';

export { formatPrice } from './product-grid';
export type { BlockView, BlockViews, ErasedView, ViewInput } from './views';
export { viewOf } from './views';

/** The view of every block of the example registry. A missing one is a type error here. */
export const exampleViews: BlockViews<ExampleRegistry> = {
  hero: HeroView,
  'product-grid': ProductGridView,
  testimonial: TestimonialView,
};
