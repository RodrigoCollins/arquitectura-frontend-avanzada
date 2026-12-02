import { describe, expectTypeOf, it } from 'vitest';
import type { PublishAnswer } from './publish-message';

type Code = Extract<PublishAnswer, { readonly ok: false }>['error']['code'];

describe('publishMessage', () => {
  it('has a sentence for exactly these codes: a new one fails here and in its switch', () => {
    // `publishMessage` assigns the error to `never` in its default branch, so a code without a
    // case is a type error that names it. This list keeps the two in step.
    expectTypeOf<Code>().toEqualTypeOf<
      | 'UNKNOWN_BLOCK'
      | 'INVALID_INPUT'
      | 'UNAUTHENTICATED'
      | 'FORBIDDEN'
      | 'RATE_LIMITED'
      | 'INTERNAL'
    >();
  });
});
