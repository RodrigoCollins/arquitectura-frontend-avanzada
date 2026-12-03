import { describe, expectTypeOf, it } from 'vitest';
import type { Attributes } from './attributes';

describe('Attributes', () => {
  it('types the allow-list: a key off the list is a type error at the call site', () => {
    expectTypeOf<{ 'afa.fn': string }>().toExtend<Attributes>();
    expectTypeOf<{ 'afa.sync.batch': number }>().toExtend<Attributes>();
    expectTypeOf<{ 'user.email': string }>().not.toExtend<Attributes>();
    expectTypeOf<{ 'afa.sync.batch': string }>().not.toExtend<Attributes>();
  });
});
