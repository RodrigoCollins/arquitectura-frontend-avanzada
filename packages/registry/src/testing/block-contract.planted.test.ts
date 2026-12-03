import fc from 'fast-check';
import { z } from 'zod';
import { defineBlock } from '../define-block';
import { blockContract } from './block-contract';

/**
 * The block contract against three blocks, each breaking one rule of "Adding a block" that a
 * remote team could break. `tooling/planted.test.ts` runs this file apart and pins which tests
 * each one fails.
 */

const title = z.object({ title: z.string().min(1).max(80) });
const titles = { 1: fc.record({ title: fc.string({ minLength: 1, maxLength: 80 }) }) };

// No description: the model is given a tool it cannot tell apart from the others.
blockContract(defineBlock({ type: 'planted-silent', version: 1, schema: title }), {
  valid: titles,
  invalid: [{ title: '' }],
});

// A transform that changes the type: what it resolves is no longer valid input of its schema.
blockContract(
  defineBlock({
    type: 'planted-transform',
    version: 1,
    description: 'A count of items, written as digits.',
    schema: z.object({
      count: z
        .string()
        .regex(/^\d{1,3}$/)
        .transform(Number),
    }),
  }),
  { valid: { 1: fc.record({ count: fc.integer({ min: 0, max: 999 }).map(String) }) }, invalid: [] },
);

// A schema looser than its own examples say: an empty title gets through.
blockContract(
  defineBlock({
    type: 'planted-lenient',
    version: 1,
    description: 'A section title.',
    schema: z.object({ title: z.string().max(80) }),
  }),
  { valid: titles, invalid: [{ title: '' }] },
);
