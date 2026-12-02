import { describe, expectTypeOf, it } from 'vitest';
import {
  type Brand,
  cssVars,
  type Theme,
  type TokenName,
  type Tokens,
  values,
} from '../generated/tokens.ts';

describe('the generated module', () => {
  it('names the brands and themes as literal unions', () => {
    expectTypeOf<Brand>().toEqualTypeOf<'registry' | 'mono'>();
    expectTypeOf<Theme>().toEqualTypeOf<'light' | 'dark'>();
  });

  it('types every token name, so a typo or a removed token is a compile error', () => {
    expectTypeOf<'colorOnSelect'>().toExtend<TokenName>();
    expectTypeOf<'colorOnSelectt'>().not.toExtend<TokenName>();
    expectTypeOf(cssVars.colorInk).toEqualTypeOf<`var(--${string})`>();
  });

  it('holds a full set of tokens for every brand and theme', () => {
    expectTypeOf(values.mono.dark).toEqualTypeOf<Tokens>();
    // @ts-expect-error: no such brand
    values.print;
  });
});
