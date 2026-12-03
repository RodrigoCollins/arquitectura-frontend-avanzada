/**
 * A finite state machine as data: a table of states, and for each state the events it handles and
 * the state each one leads to. No library: the table is the whole machine, so it can be read in a
 * review, checked by a test (`unreachableStates`) and typed from its own literal.
 */

/** A table whose every target is one of its own states. */
export type Table<T> = { readonly [S in keyof T]: { readonly [event: string]: keyof T & string } };

/** The events of a table: every key of every row. */
type EventsOf<T> = { [S in keyof T]: keyof T[S] & string }[keyof T];

export interface Machine<S extends string, E extends string> {
  readonly initial: S;
  readonly states: readonly S[];
  readonly events: readonly E[];
  /** The state `event` leads to from `state`; the same state when the row does not list it. */
  transition(state: S, event: E): S;
  /** Whether the row of `state` lists `event`. */
  handles(state: S, event: E): boolean;
}

export type StateOf<M> = M extends Machine<infer S, string> ? S : never;
export type EventOf<M> = M extends Machine<string, infer E> ? E : never;

/**
 * Defines a machine from its table. A target or an initial state the table does not have is a
 * type error, and throws here for a caller without types: a definition error fails at module
 * load, as `defineBlock` does.
 */
export function defineMachine<const T extends Table<T>>(config: {
  readonly initial: keyof T & string;
  readonly states: T;
}): Machine<keyof T & string, EventsOf<T>> {
  type S = keyof T & string;
  type E = EventsOf<T>;
  const table: Readonly<Record<string, Readonly<Record<string, string>>>> = config.states;
  const rows = new Map<string, ReadonlyMap<string, string>>(
    Object.entries(table).map(([state, row]) => [state, new Map(Object.entries(row))]),
  );
  if (!rows.has(config.initial)) {
    throw new Error(`defineMachine: initial state ${config.initial} is not a state`);
  }
  const events = new Set<string>();
  for (const [state, row] of rows) {
    for (const [event, target] of row) {
      if (!rows.has(target)) {
        throw new Error(
          `defineMachine: ${state} --${event}--> ${target}: ${target} is not a state`,
        );
      }
      events.add(event);
    }
  }
  // Every key came from the table typed `T`, so these are its states and its events.
  const states = [...rows.keys()] as S[];
  return Object.freeze({
    initial: config.initial,
    states: Object.freeze(states),
    events: Object.freeze([...events] as E[]),
    // A Map, not the object: an inherited key (`toString`, `__proto__`) is no transition.
    transition: (state: S, event: E) => (rows.get(state)?.get(event) ?? state) as S,
    handles: (state: S, event: E) => rows.get(state)?.has(event) ?? false,
  });
}

/** The states no sequence of events reaches from the initial one: dead rows of the table. */
export function unreachableStates<S extends string, E extends string>(machine: Machine<S, E>): S[] {
  const reached = new Set<S>([machine.initial]);
  for (const state of reached) {
    for (const event of machine.events) reached.add(machine.transition(state, event));
  }
  return machine.states.filter((state) => !reached.has(state));
}
