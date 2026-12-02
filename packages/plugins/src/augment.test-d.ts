import { describe, expectTypeOf, it } from 'vitest';
import type { Rendered, SlotName, SlotProps } from '.';
import './__testing__/slots';

describe('slots by module augmentation', () => {
  it('names every declared slot', () => {
    expectTypeOf<SlotName>().toEqualTypeOf<'test.actions' | 'test.panels'>();
  });
  it('gives each slot its props', () => {
    expectTypeOf<SlotProps<'test.panels'>>().toEqualTypeOf<{ readonly count: number }>();
  });
  it('renders what the host registers', () => {
    expectTypeOf<Rendered>().toEqualTypeOf<string>();
  });
});
