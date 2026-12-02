import { describe, expect, it, vi } from 'vitest';
import { exampleRegistry } from './blocks';
import type { ProductCatalog } from './blocks/product-grid';
import { BLOCK_TAG_PREFIX, blockTag, loadPlanOf } from './load';

const catalog: ProductCatalog = {
  getProducts: async (ids) =>
    ids
      .filter((id) => id !== 'GONE-1')
      .map((id) => ({ id, name: `Product ${id}`, priceCents: 1000, currency: 'EUR' })),
};

describe('blockTag', () => {
  it('tags a block instance by its id, under the reserved prefix', () => {
    expect(BLOCK_TAG_PREFIX).toBe('block:');
    expect(blockTag('grid-1')).toBe('block:grid-1');
  });
});

describe('loadPlanOf', () => {
  it('is null for a block without a loader', () => {
    const hero = { type: 'hero', version: 1, props: { title: 'Sale' } } as const;
    expect(loadPlanOf(exampleRegistry, hero, 'hero-1')).toBeNull();
  });

  it('is null for a type the registry does not know', () => {
    const unknown = { type: 'carousel', version: 1, props: {} };
    expect(loadPlanOf(exampleRegistry, unknown as never, 'c-1')).toBeNull();
  });

  it('puts the block tag first, then the tags the block declares, with its life', () => {
    const grid = {
      type: 'product-grid' as const,
      version: 1 as const,
      props: { columns: 3 as const, productIds: ['A-1', 'B-2'] },
    };
    const plan = loadPlanOf(exampleRegistry, grid, 'grid-1');
    expect(plan).toMatchObject({
      tags: ['block:grid-1', 'product:A-1', 'product:B-2'],
      life: 'hours',
    });
  });

  it('runs the loader with the props and the context the app supplies', async () => {
    const getProducts = vi.fn(catalog.getProducts);
    const grid = {
      type: 'product-grid' as const,
      version: 1 as const,
      props: { columns: 2 as const, productIds: ['A-1'] },
    };
    const data = await loadPlanOf(exampleRegistry, grid, 'grid-1')?.run({
      catalog: { getProducts },
    });
    expect(getProducts).toHaveBeenCalledWith(['A-1']);
    expect(data).toEqual({
      products: [{ id: 'A-1', name: 'Product A-1', priceCents: 1000, currency: 'EUR' }],
      missing: [],
    });
  });
});
