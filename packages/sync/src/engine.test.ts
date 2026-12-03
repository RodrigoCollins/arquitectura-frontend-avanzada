import { describe, expect, it, vi } from 'vitest';
import {
  createSyncEngine,
  type Persistence,
  pushMachine,
  type SyncEngineConfig,
  type SyncStatus,
  type Transport,
} from './engine';
import { unreachableStates } from './machine';
import { memoryDocStore } from './memory-doc-store';
import type { Mutation, Result } from './protocol';
import { createReceiver } from './receiver';
import { type FakeClock, fakeClock, simulatedNetwork } from './testing';

/** A counter that refuses to go over 3: enough domain to apply, reject and roll back. */
type Add = { readonly by: number };
type TooMany = { readonly code: 'TOO_MANY' };
const add = (total: number, { by }: Add): Result<number, TooMany> =>
  total + by > 3 ? { ok: false, error: { code: 'TOO_MANY' } } : { ok: true, value: total + by };

/** One server (a receiver over a memory store) and a network to it per client. */
function world() {
  const clock = fakeClock();
  const receiver = createReceiver({ store: memoryDocStore<number>(), initial: 0, apply: add });
  const connect = () => {
    const network = simulatedNetwork({
      clock,
      server: (mutations: readonly Mutation<Add>[]) => receiver.push('counter', mutations),
    });
    const transport: Transport<number, Add, TooMany> = async (mutations) => {
      const answer = await network.send(mutations);
      if (!answer.ok) throw new Error(answer.error.code);
      return { status: 'answered', answer: answer.value };
    };
    return { network, transport };
  };
  const engine = (
    clientId: string,
    transport: Transport<number, Add, TooMany>,
    more: Partial<SyncEngineConfig<number, Add, TooMany>> = {},
  ) =>
    createSyncEngine<number, Add, TooMany>({
      clientId,
      initial: 0,
      apply: add,
      transport,
      clock,
      random: () => 0.5,
      ...more,
    });
  const server = async () => {
    const answer = await receiver.push('counter', []);
    return answer.ok ? answer.value.snapshot : null;
  };
  return { clock, connect, engine, server };
}

/** Runs the clock until the engine has nothing left to push. */
async function drain(clock: FakeClock) {
  for (let step = 0; step < 200 && clock.pending() > 0; step += 1) await clock.advance(100);
}

describe('createSyncEngine: local first', () => {
  it('shows a mutation at once, then confirms it with the server', async () => {
    const { clock, connect, engine, server } = world();
    const counter = engine('tab-1', connect().transport);
    expect(counter.mutate({ by: 1 })).toEqual({
      ok: true,
      value: { clientId: 'tab-1', seq: 1, payload: { by: 1 } },
    });
    expect(counter.view()).toMatchObject({ state: 1, status: 'pushing', pending: [{ seq: 1 }] });
    expect(counter.view().confirmed).toEqual({ version: 0, state: 0 });
    await drain(clock);
    expect(counter.view()).toMatchObject({
      state: 1,
      status: 'idle',
      pending: [],
      confirmed: { version: 1, state: 1 },
    });
    expect(await server()).toEqual({ version: 1, state: 1 });
  });

  it('refuses a mutation its own rules reject, before the network', () => {
    const { connect, engine } = world();
    const counter = engine('tab-1', connect().transport);
    expect(counter.mutate({ by: 4 })).toEqual({ ok: false, error: { code: 'TOO_MANY' } });
    expect(counter.view().pending).toEqual([]);
    expect(counter.view().status).toBe('idle');
  });

  it('rolls a mutation back when the server rejects it, and says why', async () => {
    const { clock, connect, engine } = world();
    const other = engine('tab-2', connect().transport);
    const counter = engine('tab-1', connect().transport);
    other.mutate({ by: 3 });
    await drain(clock);
    // tab-1 has not heard of it: by its view, there is room.
    expect(counter.mutate({ by: 1 }).ok).toBe(true);
    expect(counter.view().state).toBe(1);
    await drain(clock);
    expect(counter.view()).toMatchObject({ state: 3, pending: [], confirmed: { state: 3 } });
    expect(counter.view().rejections).toEqual([
      { mutation: { clientId: 'tab-1', seq: 1, payload: { by: 1 } }, error: { code: 'TOO_MANY' } },
    ]);
  });

  it('notifies its subscribers on every change, with a new view each time', async () => {
    const { clock, connect, engine } = world();
    const counter = engine('tab-1', connect().transport);
    const views: unknown[] = [];
    const unsubscribe = counter.subscribe(() => views.push(counter.view()));
    const before = counter.view();
    expect(counter.view()).toBe(before);
    counter.mutate({ by: 1 });
    await drain(clock);
    unsubscribe();
    counter.mutate({ by: 1 });
    expect(views.length).toBeGreaterThan(1);
    expect(new Set(views).size).toBe(views.length);
    expect(views).not.toContain(counter.view());
  });
  it('keeps the same state object while only the status changes: a memo keyed on it holds', async () => {
    const clock = fakeClock();
    const list = createSyncEngine<readonly number[], number, never>({
      clientId: 'tab-1',
      initial: [],
      apply: (items, item) => ({ ok: true, value: [...items, item] }),
      transport: () => Promise.reject(new Error('offline')),
      clock,
      random: () => 0.5,
    });
    list.mutate(1);
    const pushing = list.view();
    await clock.advance(1);
    expect(list.view().status).toBe('waiting');
    expect(list.view()).not.toBe(pushing);
    expect(list.view().state).toBe(pushing.state);
  });
});

describe('createSyncEngine: an unreliable network', () => {
  it('keeps the mutations while offline, backs off, and sends them in order once it heals', async () => {
    const { clock, connect, engine, server } = world();
    const { network, transport } = connect();
    const counter = engine('tab-1', transport, { limits: { baseDelayMs: 1000 } });
    network.partition();
    counter.mutate({ by: 1 });
    counter.mutate({ by: 1 });
    await clock.advance(50);
    expect(counter.view()).toMatchObject({ status: 'waiting', failures: 1, state: 2 });
    await clock.advance(10_000);
    expect(counter.view().failures).toBeGreaterThan(1);
    expect(network.delivered()).toBe(0);
    network.heal();
    counter.sync();
    await drain(clock);
    expect(counter.view()).toMatchObject({ status: 'idle', failures: 0, pending: [], state: 2 });
    expect(await server()).toEqual({ version: 2, state: 2 });
  });

  it('applies a mutation once when its answer was lost and it was sent again', async () => {
    const { clock, connect, engine, server } = world();
    const { network, transport } = connect();
    const counter = engine('tab-1', transport);
    network.loseNextAnswer();
    counter.mutate({ by: 1 });
    await drain(clock);
    expect(network.delivered()).toBe(2);
    expect(counter.view()).toMatchObject({ pending: [], state: 1, rejections: [] });
    expect(await server()).toEqual({ version: 1, state: 1 });
  });

  it('applies a mutation once when the network delivers its request twice', async () => {
    const { clock, connect, engine, server } = world();
    const { network, transport } = connect();
    const counter = engine('tab-1', transport);
    network.duplicateNextRequest();
    counter.mutate({ by: 1 });
    await drain(clock);
    expect(network.delivered()).toBe(2);
    expect(await server()).toEqual({ version: 1, state: 1 });
  });

  it('gives up on a request after its timeout, and ignores the answer if it comes later', async () => {
    const { clock, engine } = world();
    const answers: ((value: Awaited<ReturnType<Transport<number, Add, TooMany>>>) => void)[] = [];
    const slow: Transport<number, Add, TooMany> = () =>
      new Promise((resolve) => answers.push(resolve));
    const counter = engine('tab-1', slow, { limits: { timeoutMs: 100 } });
    counter.mutate({ by: 1 });
    await clock.advance(150);
    expect(counter.view().status).toBe('waiting');
    answers[0]?.({
      status: 'answered',
      answer: { snapshot: { version: 9, state: 3 }, outcomes: [] },
    });
    await clock.advance(0);
    expect(counter.view()).toMatchObject({ confirmed: { version: 0 }, pending: [{ seq: 1 }] });
  });

  it('waits longer after each timeout, so a network slower than the first one still gets through', async () => {
    const clock = fakeClock();
    const receiver = createReceiver({ store: memoryDocStore<number>(), initial: 0, apply: add });
    const network = simulatedNetwork({
      clock,
      server: (mutations: readonly Mutation<Add>[]) => receiver.push('counter', mutations),
      latency: () => 100,
    });
    const counter = createSyncEngine<number, Add, TooMany>({
      clientId: 'tab-1',
      initial: 0,
      apply: add,
      transport: async (mutations) => {
        const answer = await network.send(mutations);
        if (!answer.ok) throw new Error(answer.error.code);
        return { status: 'answered', answer: answer.value };
      },
      clock,
      random: () => 0.5,
      limits: { timeoutMs: 150 },
    });
    counter.mutate({ by: 1 });
    await drain(clock);
    expect(counter.view()).toMatchObject({ pending: [], confirmed: { version: 1, state: 1 } });
  });

  it('has one push in flight at a time: mutations made meanwhile go in the next one', async () => {
    const { clock, connect, engine } = world();
    const { transport } = connect();
    let inFlight = 0;
    let most = 0;
    const counting: Transport<number, Add, TooMany> = async (mutations) => {
      inFlight += 1;
      most = Math.max(most, inFlight);
      try {
        return await transport(mutations);
      } finally {
        inFlight -= 1;
      }
    };
    const sent = vi.fn(counting);
    const counter = engine('tab-1', sent);
    counter.mutate({ by: 1 });
    counter.mutate({ by: 1 });
    await clock.advance(5);
    counter.mutate({ by: 1 });
    counter.sync();
    await drain(clock);
    expect(most).toBe(1);
    expect(sent.mock.calls.map(([mutations]) => mutations.map(({ seq }) => seq))).toEqual([
      [1],
      [2, 3],
    ]);
  });

  it('backs off when an answer settles none of the batch, instead of pushing again at once', async () => {
    const { clock, engine } = world();
    const empty = vi.fn<Transport<number, Add, TooMany>>(async () => ({
      status: 'answered',
      answer: { snapshot: { version: 0, state: 0 }, outcomes: [] },
    }));
    const counter = engine('tab-1', empty);
    counter.mutate({ by: 1 });
    await clock.advance(100);
    expect(empty).toHaveBeenCalledTimes(1);
    expect(counter.view()).toMatchObject({ status: 'waiting', failures: 1, pending: [{ seq: 1 }] });
  });

  it('takes an older version as the word of the server, and counts it as a reset the UI can show', async () => {
    const { clock, engine } = world();
    const answers = [
      { version: 2, state: 2 },
      { version: 0, state: 0 },
    ];
    const forgetful: Transport<number, Add, TooMany> = async () => ({
      status: 'answered',
      answer: { snapshot: answers.shift() ?? { version: 0, state: 0 }, outcomes: [] },
    });
    const counter = engine('tab-1', forgetful);
    counter.sync();
    await clock.advance(1);
    expect(counter.view()).toMatchObject({ confirmed: { version: 2 }, resets: 0 });
    counter.sync();
    await clock.advance(1);
    expect(counter.view()).toMatchObject({ confirmed: { version: 0, state: 0 }, resets: 1 });
  });

  it('drops a batch the server refuses outright, as a rejection, instead of retrying it forever', async () => {
    const { clock, engine } = world();
    const refusing: Transport<number, Add, TooMany> = async () => ({ status: 'refused' });
    const counter = engine('tab-1', refusing);
    counter.mutate({ by: 1 });
    await drain(clock);
    expect(counter.view()).toMatchObject({ pending: [], state: 0, status: 'idle' });
    expect(counter.view().rejections).toEqual([
      { mutation: { clientId: 'tab-1', seq: 1, payload: { by: 1 } }, error: { code: 'REFUSED' } },
    ]);
  });
});

describe('createSyncEngine: bounds', () => {
  it('refuses a client id the receiver would refuse: one bad key would cost the whole batch', () => {
    const { connect, engine } = world();
    for (const clientId of ['', 'tab 1', 'x'.repeat(65)]) {
      expect(() => engine(clientId, connect().transport)).toThrow(RangeError);
    }
  });

  it('holds at most maxPending mutations: the next one is QUEUE_FULL', () => {
    const { connect, engine } = world();
    const { network, transport } = connect();
    network.partition();
    const counter = engine('tab-1', transport, { limits: { maxPending: 2 } });
    counter.mutate({ by: 0 });
    counter.mutate({ by: 0 });
    expect(counter.mutate({ by: 0 })).toEqual({ ok: false, error: { code: 'QUEUE_FULL' } });
  });

  it('sends at most batchSize mutations per push', async () => {
    const { clock, connect, engine } = world();
    const sent = vi.fn(connect().transport);
    const counter = engine('tab-1', sent, { limits: { batchSize: 2 } });
    for (let index = 0; index < 5; index += 1) counter.mutate({ by: 0 });
    await drain(clock);
    expect(sent.mock.calls.map(([mutations]) => mutations.length)).toEqual([1, 2, 2]);
  });

  it('keeps the last maxRejections rejections', async () => {
    const { clock, engine } = world();
    const refusing: Transport<number, Add, TooMany> = async () => ({ status: 'refused' });
    const counter = engine('tab-1', refusing, { limits: { maxRejections: 2 } });
    for (let index = 0; index < 4; index += 1) counter.mutate({ by: 0 });
    await drain(clock);
    expect(counter.view().rejections.map(({ mutation }) => mutation.seq)).toEqual([3, 4]);
  });

  it('stops: no timer left, no push, no mutation', async () => {
    const { clock, connect, engine } = world();
    const sent = vi.fn(connect().transport);
    const counter = engine('tab-1', sent);
    counter.stop();
    expect(counter.mutate({ by: 1 })).toEqual({ ok: false, error: { code: 'STOPPED' } });
    counter.sync();
    await drain(clock);
    expect(sent).not.toHaveBeenCalled();
    expect(counter.view().status).toBe('stopped');
    expect(clock.pending()).toBe(0);
  });
});

describe('createSyncEngine: persistence', () => {
  const memory = () => {
    let saved: unknown = null;
    const store: Persistence<number, Add> = {
      read: () => saved,
      write: (value) => {
        saved = JSON.parse(JSON.stringify(value));
      },
    };
    return {
      store,
      set: (value: unknown) => {
        saved = value;
      },
      get: () => saved,
    };
  };
  const decode = {
    decodeState: (raw: unknown) => (Number.isSafeInteger(raw) ? (raw as number) : null),
    decodePayload: (raw: unknown) => {
      const by = (raw as { by?: unknown } | null)?.by;
      return Number.isSafeInteger(by) ? { by: by as number } : null;
    },
  };

  it('starts from what an earlier engine left, under its own client id', async () => {
    const { clock, connect, engine, server } = world();
    const disk = memory();
    const { network, transport } = connect();
    network.partition();
    const first = engine('tab-1', transport, { persistence: { store: disk.store, ...decode } });
    first.mutate({ by: 1 });
    first.stop();
    network.heal();
    const second = engine('tab-2', transport, { persistence: { store: disk.store, ...decode } });
    expect(second.view()).toMatchObject({ state: 1, pending: [{ clientId: 'tab-1', seq: 1 }] });
    expect(second.mutate({ by: 1 }).ok && second.view().pending.at(-1)).toMatchObject({
      clientId: 'tab-2',
      seq: 1,
    });
    second.sync();
    await drain(clock);
    expect(await server()).toEqual({ version: 2, state: 2 });
    expect(disk.get()).toMatchObject({ pending: [], confirmed: { version: 2, state: 2 } });
  });

  it('reads what it stored as untrusted: a record it cannot read is a fresh start', () => {
    const { connect, engine } = world();
    const entry = { clientId: 'old-tab', seq: 1, payload: { by: 1 } };
    for (const raw of [
      'not an object',
      { schema: 2, confirmed: { version: 1, state: 1 }, pending: [entry] },
      { confirmed: { version: 1, state: 1 }, pending: [entry] },
      { schema: 1, confirmed: { version: 1, state: 1 }, pending: 'x' },
      {
        schema: 1,
        get confirmed() {
          throw new Error('a getter that throws');
        },
      },
    ]) {
      const disk = memory();
      disk.set(raw);
      const counter = engine('tab-1', connect().transport, {
        persistence: { store: disk.store, ...decode },
      });
      expect(counter.view().confirmed).toEqual({ version: 0, state: 0 });
      expect(counter.view().pending).toEqual([]);
    }
  });

  it('drops only what it cannot read: one bad entry never costs the rest of the outbox', () => {
    const { connect, engine } = world();
    const disk = memory();
    disk.set({
      schema: 1,
      confirmed: { version: -1, state: 0 },
      pending: [
        { clientId: 'old-tab', seq: 1, payload: { by: 1 } },
        { clientId: '', seq: 2, payload: { by: 1 } },
        { clientId: 'old tab', seq: 3, payload: { by: 1 } },
        { clientId: 'old-tab', seq: 4, payload: {} },
        { clientId: 'old-tab', seq: 5, payload: { by: 2 } },
      ],
    });
    const counter = engine('tab-1', connect().transport, {
      persistence: { store: disk.store, ...decode },
    });
    expect(counter.view().confirmed).toEqual({ version: 0, state: 0 });
    expect(counter.view().pending.map(({ seq }) => seq)).toEqual([1, 5]);
    expect(counter.view().state).toBe(3);
  });

  it('keeps working in memory when the storage refuses to write', () => {
    const { connect, engine } = world();
    const full: Persistence<number, Add> = {
      read: () => null,
      write: () => {
        throw new Error('QuotaExceededError');
      },
    };
    const counter = engine('tab-1', connect().transport, {
      persistence: { store: full, ...decode },
    });
    expect(counter.mutate({ by: 1 }).ok).toBe(true);
    expect(counter.view().state).toBe(1);
  });
});

describe('pushMachine', () => {
  it('has no unreachable state, and every state but stopped can get back to idle', () => {
    expect(unreachableStates(pushMachine)).toEqual([]);
    for (const state of pushMachine.states.filter((name) => name !== 'stopped')) {
      const reached = new Set<SyncStatus>([state]);
      for (const from of reached) {
        for (const event of pushMachine.events) reached.add(pushMachine.transition(from, event));
      }
      expect(reached.has('idle'), state).toBe(true);
    }
  });

  it('stops from every state, and nothing leaves stopped', () => {
    for (const state of pushMachine.states) {
      expect(pushMachine.transition(state, 'STOP')).toBe('stopped');
    }
    for (const event of pushMachine.events) {
      expect(pushMachine.transition('stopped', event)).toBe('stopped');
    }
  });
});
