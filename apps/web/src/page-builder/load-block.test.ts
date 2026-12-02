import { cacheLife, cacheTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { loadBlockData } from './load-block';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));

const grid = {
  type: 'product-grid' as const,
  version: 1 as const,
  props: { columns: 3 as const, productIds: ['KETTLE-1', 'GONE-9'] },
};

describe('loadBlockData', () => {
  beforeEach(() => vi.clearAllMocks());

  it('tags the entry with the block first, then the data it read, and sets its life', async () => {
    await loadBlockData('grid-1', grid);
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith(
      'block:grid-1',
      'product:KETTLE-1',
      'product:GONE-9',
    );
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith('hours');
  });

  it('loads through the catalog the app supplies', async () => {
    await expect(loadBlockData('grid-1', grid)).resolves.toMatchObject({
      products: [{ id: 'KETTLE-1', currency: 'EUR' }],
      missing: ['GONE-9'],
    });
  });

  it('returns null for a block without a loader, tagged with the block alone', async () => {
    const hero = { type: 'hero' as const, version: 1 as const, props: { title: 'Sale' } };
    await expect(loadBlockData('hero-1', hero)).resolves.toBeNull();
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith('block:hero-1');
  });
});
