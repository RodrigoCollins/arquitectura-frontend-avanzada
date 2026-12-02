import { describe, expectTypeOf, it } from 'vitest';
import type { PopoverProps } from './popover';

describe('PopoverProps', () => {
  it('takes a heading level from 2 to 6: h1 is the page title, and HTML stops at h6', () => {
    expectTypeOf<NonNullable<PopoverProps['headingLevel']>>().toEqualTypeOf<2 | 3 | 4 | 5 | 6>();
    // @ts-expect-error: a popover never holds the page's h1.
    const one: PopoverProps['headingLevel'] = 1;
    // @ts-expect-error: there is no h7.
    const seven: PopoverProps['headingLevel'] = 7;
    expectTypeOf(one).not.toBeNever();
    expectTypeOf(seven).not.toBeNever();
  });
});
