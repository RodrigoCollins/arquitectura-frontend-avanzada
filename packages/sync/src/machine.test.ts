import { describe, expect, it } from 'vitest';
import { defineMachine, unreachableStates } from './machine';

const door = defineMachine({
  initial: 'closed',
  states: {
    closed: { OPEN: 'open', LOCK: 'locked' },
    open: { CLOSE: 'closed' },
    locked: { UNLOCK: 'closed' },
  },
});

describe('defineMachine: a state machine as a table', () => {
  it('moves along the table', () => {
    expect(door.initial).toBe('closed');
    expect(door.transition('closed', 'OPEN')).toBe('open');
    expect(door.transition('open', 'CLOSE')).toBe('closed');
    expect(door.transition('closed', 'LOCK')).toBe('locked');
  });

  it('ignores an event the state does not list: it stays where it is', () => {
    expect(door.transition('locked', 'OPEN')).toBe('locked');
    expect(door.transition('open', 'LOCK')).toBe('open');
    expect(door.handles('locked', 'OPEN')).toBe(false);
    expect(door.handles('locked', 'UNLOCK')).toBe(true);
  });

  it('lists its states and its events', () => {
    expect(door.states).toEqual(['closed', 'open', 'locked']);
    expect(door.events).toEqual(['OPEN', 'LOCK', 'CLOSE', 'UNLOCK']);
  });

  it('does not read an inherited key as a transition', () => {
    const machine = door as unknown as { transition(state: string, event: string): string };
    expect(machine.transition('closed', 'toString')).toBe('closed');
    expect(machine.transition('closed', '__proto__')).toBe('closed');
  });

  it('throws at definition on a target or an initial state the table does not have', () => {
    expect(() =>
      defineMachine({
        initial: 'a',
        states: { a: { GO: 'b' as 'a' } },
      }),
    ).toThrow('a --GO--> b: b is not a state');
    expect(() => defineMachine({ initial: 'z' as 'a', states: { a: {} } })).toThrow(
      'initial state z is not a state',
    );
  });

  it('finds the states no path from the initial state reaches', () => {
    expect(unreachableStates(door)).toEqual([]);
    const island = defineMachine({
      initial: 'a',
      states: { a: { GO: 'b' }, b: { BACK: 'a' }, c: { GO: 'a' } },
    });
    expect(unreachableStates(island)).toEqual(['c']);
  });
});
