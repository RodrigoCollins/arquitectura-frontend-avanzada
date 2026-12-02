import { describe, expect, it } from 'vitest';
import { exampleRegistry } from '..';

describe('product-grid', () => {
  it('defaults to 3 columns', async () => {
    await expect(
      exampleRegistry.resolveBlock({
        type: 'product-grid',
        version: 1,
        props: { productIds: ['A-1'] },
      }),
    ).resolves.toMatchObject({ ok: true, value: { props: { columns: 3, productIds: ['A-1'] } } });
  });

  it.each([
    [{ productIds: [] }, ['productIds']],
    [{ productIds: Array.from({ length: 25 }, (_, index) => `SKU-${index}`) }, ['productIds']],
    [{ productIds: ['lowercase'] }, ['productIds', 0]],
    [{ productIds: ['A-1'], columns: 5 }, ['columns']],
  ])('falls back on %j', async (props, path) => {
    const result = await exampleRegistry.resolveBlock({ type: 'product-grid', version: 1, props });
    expect(result.ok || result.error.reason).toHaveProperty('issues.0.path', path);
  });
});
