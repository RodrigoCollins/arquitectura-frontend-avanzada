import { loadPlanOf } from '@afa/registry';
import { cacheLife, cacheTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { UndeclaredTagError } from '../cache/tags';
import { loadBlockData } from './load-block';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('@afa/registry', async (actual) => {
  const registry = await actual<typeof import('@afa/registry')>();
  return { ...registry, loadPlanOf: vi.fn(registry.loadPlanOf) };
});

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

  it('refuses a tag of a family the scope does not declare: no entry nothing could expire', async () => {
    vi.mocked(loadPlanOf).mockReturnValueOnce({
      tags: ['block:grid-1', 'price:KETTLE-1'],
      life: 'hours',
      run: async () => ({ products: [] }),
    });
    await expect(loadBlockData('grid-1', grid)).rejects.toThrow(UndeclaredTagError);
    expect(cacheTag).not.toHaveBeenCalled();
  });
});
