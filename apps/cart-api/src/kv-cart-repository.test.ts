import { cartOf } from '@afa/cart';
import { cartRepositoryContract } from '@afa/cart/testing';
import { describe, expect, it } from 'vitest';
import { memoryKv } from './__testing__/memory-kv';
import { kvCartRepository } from './kv-cart-repository';

cartRepositoryContract('kvCartRepository', () => kvCartRepository(memoryKv().store));

describe('kvCartRepository', () => {
  it('keeps one JSON record per cart under cart:<id>', async () => {
    const { store, items } = memoryKv();
    await kvCartRepository(store).save(cartOf('c-1', 0, [{ sku: 'MUG-2', quantity: 1 }]));
    expect(JSON.parse(items.get('cart:c-1') ?? '')).toEqual({
      version: 1,
      lines: [{ sku: 'MUG-2', quantity: 1 }],
    });
  });

  it('rejects a save past the largest safe version and keeps the record it has', async () => {
    const record = JSON.stringify({ version: Number.MAX_SAFE_INTEGER, lines: [] });
    const { store, items } = memoryKv([['cart:c-1', record]]);
    await expect(
      kvCartRepository(store).save(cartOf('c-1', Number.MAX_SAFE_INTEGER, [])),
    ).rejects.toThrow('cart version overflow');
    expect(items.get('cart:c-1')).toBe(record);
  });

  it('reads a record it cannot trust as no cart, and lets a save replace it', async () => {
    for (const record of [
      '{',
      '{"version":1,"lines":[{"sku":"MUG-2","quantity":0}]}',
      '{"lines":[]}',
    ]) {
      const { store } = memoryKv([['cart:c-1', record]]);
      const carts = kvCartRepository(store);
      expect(await carts.load('c-1'), record).toBeNull();
      expect((await carts.save(cartOf('c-1', 0, []))).status).toBe('saved');
    }
  });
});
