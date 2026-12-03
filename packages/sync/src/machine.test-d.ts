import { describe, expectTypeOf, it } from 'vitest';
import { defineMachine, type StateOf } from './machine';

const door = defineMachine({
  initial: 'closed',
  states: {
    closed: { OPEN: 'open' },
    open: { CLOSE: 'closed' },
  },
});

describe('defineMachine types', () => {
  it('infers the states and the events from the table', () => {
    expectTypeOf<StateOf<typeof door>>().toEqualTypeOf<'closed' | 'open'>();
    expectTypeOf(door.transition).parameter(1).toEqualTypeOf<'OPEN' | 'CLOSE'>();
    expectTypeOf(door.transition('closed', 'OPEN')).toEqualTypeOf<'closed' | 'open'>();
  });

  it('rejects a target that is not a state, and an event no state lists', () => {
    defineMachine({
      initial: 'a',
      // @ts-expect-error: 'b' is not a state of the table
      states: { a: { GO: 'b' } },
    });
    // @ts-expect-error: no state lists KNOCK
    door.transition('closed', 'KNOCK');
    // @ts-expect-error: 'ajar' is not a state
    door.transition('ajar', 'OPEN');
  });
});
