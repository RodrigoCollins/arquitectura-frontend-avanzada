import { describe, expect, it } from 'vitest';
import { memoryDocStore } from './memory-doc-store';
import { emptyDoc } from './receiver';

const doc = (version: number) => ({ ...emptyDoc('x'), version });

describe('memoryDocStore', () => {
  it('stores a doc only over the version it was read at (0: nothing stored)', async () => {
    const store = memoryDocStore<string>();
    expect(await store.save('k', doc(1), 0)).toBe(true);
    expect(await store.save('k', doc(2), 0)).toBe(false);
    expect(await store.save('k', doc(2), 1)).toBe(true);
    expect((await store.load('k'))?.version).toBe(2);
    expect(await store.load('other')).toBeNull();
  });

  it('keeps at most its capacity, dropping the doc used least recently', async () => {
    const store = memoryDocStore<string>(2);
    await store.save('a', doc(1), 0);
    await store.save('b', doc(1), 0);
    await store.load('a');
    await store.save('c', doc(1), 0);
    expect(await store.load('b')).toBeNull();
    expect(await store.load('a')).not.toBeNull();
    expect(await store.load('c')).not.toBeNull();
  });

  it('refuses a capacity that could hold nothing', () => {
    expect(() => memoryDocStore(0)).toThrow(RangeError);
  });
});
