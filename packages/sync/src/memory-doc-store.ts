import type { Doc, DocStore } from './receiver';

/** The docs a memory store keeps by default: a demo server must not grow without a bound. */
export const DEFAULT_CAPACITY = 1000;

/**
 * Docs in a `Map`, in the memory of one process: the fake of the tests and the store of the demo
 * server. The check of the version and the write run with no `await` between them, so in one
 * JavaScript thread a save is atomic. Past its capacity it forgets the doc used least recently:
 * anyone may sync a new key, so an unbounded map is a memory leak an attacker controls.
 */
export function memoryDocStore<S>(capacity: number = DEFAULT_CAPACITY): DocStore<S> {
  if (!Number.isSafeInteger(capacity) || capacity < 1) {
    throw new RangeError('memoryDocStore: the capacity is a positive integer');
  }
  const docs = new Map<string, Doc<S>>();
  const touch = (key: string, doc: Doc<S>) => {
    // A Map iterates in insertion order: re-inserting makes the key the most recent.
    docs.delete(key);
    docs.set(key, doc);
    for (const oldest of docs.keys()) {
      if (docs.size <= capacity) break;
      docs.delete(oldest);
    }
  };
  return {
    async load(key) {
      const doc = docs.get(key);
      if (doc === undefined) return null;
      touch(key, doc);
      return doc;
    },
    async save(key, doc, expected) {
      if ((docs.get(key)?.version ?? 0) !== expected) return false;
      touch(key, doc);
      return true;
    },
  };
}
