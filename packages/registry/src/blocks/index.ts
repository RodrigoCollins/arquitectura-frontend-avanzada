import { createRegistry } from '../registry';
import { hero } from './hero';
import { productGrid } from './product-grid';
import { testimonial } from './testimonial';

/**
 * The example registry: the LATEST version of every block under `src/blocks/`.
 * `blocks.contract.test.ts` fails, naming the directory, when one is missing here.
 */
export const exampleRegistry = createRegistry([hero, productGrid, testimonial]);

export type ExampleRegistry = typeof exampleRegistry;
