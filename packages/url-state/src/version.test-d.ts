import { describe, expectTypeOf, it } from 'vitest';
import { choice, token, tokenSet } from './kinds';
import { defineUrlVersion, type StateOf } from './version';

const ID = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const v1 = defineUrlVersion({
  version: 1,
  fields: {
    tab: choice(['outline', 'notes'], 'outline'),
    block: token({ pattern: ID, maxLength: 64 }),
  },
});

describe('url version types', () => {
  it('infers the state of a version from its fields', () => {
    expectTypeOf<StateOf<typeof v1>>().toEqualTypeOf<{
      readonly tab: 'outline' | 'notes';
      readonly block: string;
    }>();
  });

  it('types the migration by the two versions it joins', () => {
    defineUrlVersion({
      version: 2,
      fields: { select: tokenSet({ pattern: ID, maxLength: 64, maxItems: 8 }) },
      migrate: {
        from: v1,
        up: (state) => {
          expectTypeOf(state).toEqualTypeOf<StateOf<typeof v1>>();
          return { select: [state.block] };
        },
      },
    });
    defineUrlVersion({
      version: 2,
      fields: { select: tokenSet({ pattern: ID, maxLength: 64, maxItems: 8 }) },
      // @ts-expect-error the migration must return the state of version 2
      migrate: { from: v1, up: ({ block }) => ({ block }) },
    });
  });
});
