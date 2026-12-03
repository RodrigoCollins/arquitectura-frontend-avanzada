import { describe, expect, it, vi } from 'vitest';
import { memoryDocStore } from './memory-doc-store';
import type { Mutation, Result } from './protocol';
import {
  createReceiver,
  type Doc,
  type DocStore,
  emptyDoc,
  MAX_CLIENTS,
  receive,
} from './receiver';

/** A counter that refuses to go over 3: enough domain to apply, reject and replay. */
type Add = { readonly by: number };
const add = (total: number, { by }: Add): Result<number, { readonly code: 'TOO_MANY' }> =>
  total + by > 3 ? { ok: false, error: { code: 'TOO_MANY' } } : { ok: true, value: total + by };

const m = (clientId: string, seq: number, by = 1): Mutation<Add> => ({
  clientId,
  seq,
  payload: { by },
});

describe('receive: apply each mutation once, in the order it was sent', () => {
  it('applies the mutations and moves the version once per mutation it processes', () => {
    const { doc, outcomes } = receive(emptyDoc(0), [m('a', 1), m('a', 2)], add);
    expect(doc.state).toBe(2);
    expect(doc.version).toBe(2);
    expect(outcomes).toEqual([
      { clientId: 'a', seq: 1, status: 'applied' },
      { clientId: 'a', seq: 2, status: 'applied' },
    ]);
  });

  it('answers a replayed mutation as a duplicate and changes nothing', () => {
    const first = receive(emptyDoc(0), [m('a', 1)], add).doc;
    const again = receive(first, [m('a', 1)], add);
    expect(again.doc).toBe(first);
    expect(again.outcomes).toEqual([{ clientId: 'a', seq: 1, status: 'duplicate' }]);
  });

  it('counts a rejected mutation as processed: its replay is a duplicate, never a second try', () => {
    const full = receive(emptyDoc(0), [m('b', 1, 3)], add).doc;
    const rejected = receive(full, [m('a', 1)], add);
    expect(rejected.outcomes).toEqual([
      { clientId: 'a', seq: 1, status: 'rejected', error: { code: 'TOO_MANY' } },
    ]);
    const emptied = receive(rejected.doc, [m('b', 2, -3)], add).doc;
    // Room again: a second evaluation would apply it, so a lost answer would change the outcome.
    const replay = receive(emptied, [m('a', 1)], add);
    expect(replay.outcomes).toEqual([{ clientId: 'a', seq: 1, status: 'duplicate' }]);
    expect(replay.doc.state).toBe(0);
  });

  it('keeps the sequence of each client apart, and lets a sequence skip numbers', () => {
    const { doc, outcomes } = receive(emptyDoc(0), [m('a', 1), m('b', 1), m('a', 5)], add);
    expect(doc.state).toBe(3);
    expect(outcomes.map(({ status }) => status)).toEqual(['applied', 'applied', 'applied']);
    expect(receive(doc, [m('a', 4)], add).outcomes[0]?.status).toBe('duplicate');
  });

  it(`remembers at most ${MAX_CLIENTS} clients, forgetting the one it saw least recently`, () => {
    let doc: Doc<number> = emptyDoc(0);
    for (let index = 0; index <= MAX_CLIENTS; index += 1) {
      doc = receive(doc, [m(`client-${index}`, 1, 0)], add).doc;
    }
    expect(doc.clients).toHaveLength(MAX_CLIENTS);
    expect(doc.clients.map(({ id }) => id)).not.toContain('client-0');
    expect(doc.clients.at(-1)).toEqual({ id: `client-${MAX_CLIENTS}`, lastSeq: 1 });
  });

  it('treats a client it forgot as a new one: a replay that late applies again (the price of the bound)', () => {
    let doc = receive(emptyDoc(0), [m('victim', 1)], add).doc;
    for (let index = 0; index < MAX_CLIENTS; index += 1) {
      doc = receive(doc, [m(`client-${index}`, 1, 0)], add).doc;
    }
    expect(receive(doc, [m('victim', 1)], add).outcomes).toEqual([
      { clientId: 'victim', seq: 1, status: 'applied' },
    ]);
  });

  it('refuses a mutation it cannot key: the caller validates input first', () => {
    for (const bad of [
      m('', 1),
      m('a b', 1),
      m('a', 0),
      m('a', 1.5),
      m('a', Number.MAX_SAFE_INTEGER + 1),
    ]) {
      expect(() => receive(emptyDoc(0), [bad], add)).toThrow(RangeError);
    }
  });
});

describe('createReceiver: receive over a store, with optimistic concurrency', () => {
  it('stores what changed and answers the snapshot with the outcomes', async () => {
    const store = memoryDocStore<number>();
    const receiver = createReceiver({ store, initial: 0, apply: add });
    expect(await receiver.push('cart-1', [m('a', 1)])).toEqual({
      ok: true,
      value: {
        snapshot: { version: 1, state: 1 },
        outcomes: [{ clientId: 'a', seq: 1, status: 'applied' }],
      },
    });
    expect((await store.load('cart-1'))?.state).toBe(1);
  });

  it('answers a pull (no mutations) or a replay without writing', async () => {
    const store = memoryDocStore<number>();
    const receiver = createReceiver({ store, initial: 0, apply: add });
    await receiver.push('cart-1', [m('a', 1)]);
    const save = vi.spyOn(store, 'save');
    expect(await receiver.push('cart-1', [])).toEqual({
      ok: true,
      value: { snapshot: { version: 1, state: 1 }, outcomes: [] },
    });
    await receiver.push('cart-1', [m('a', 1)]);
    expect(save).not.toHaveBeenCalled();
  });

  it('receives again on the newer doc when another push saved first: both count', async () => {
    const inner = memoryDocStore<number>();
    const receiver = createReceiver({ store: inner, initial: 0, apply: add });
    let raced = false;
    const racing: DocStore<number> = {
      load: (key) => inner.load(key),
      async save(key, doc, expected) {
        if (!raced) {
          raced = true;
          // Another device's push lands between this push's load and its save.
          await receiver.push(key, [m('other', 1)]);
        }
        return inner.save(key, doc, expected);
      },
    };
    const answer = await createReceiver({ store: racing, initial: 0, apply: add }).push('cart-1', [
      m('a', 1),
    ]);
    expect(answer.ok && answer.value.snapshot).toEqual({ version: 2, state: 2 });
  });

  it('answers CONFLICT when it loses the race every time', async () => {
    const store: DocStore<number> = { load: async () => null, save: async () => false };
    const receiver = createReceiver({ store, initial: 0, apply: add });
    expect(await receiver.push('cart-1', [m('a', 1)])).toEqual({
      ok: false,
      error: { code: 'CONFLICT' },
    });
  });
});
