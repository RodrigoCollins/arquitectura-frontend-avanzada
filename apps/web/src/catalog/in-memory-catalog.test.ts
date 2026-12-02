import { describe, expect, it } from 'vitest';
import { createInMemoryCatalog } from './in-memory-catalog';

const kettle = { id: 'KETTLE-1', name: 'Kettle', priceCents: 4990, currency: 'EUR' };
const mug = { id: 'MUG-2', name: 'Mug', priceCents: 1200, currency: 'EUR' };

describe('in-memory catalog', () => {
  it('returns the products it knows among the ids, leaving the unknown ones out', async () => {
    const catalog = createInMemoryCatalog([kettle, mug]);
    await expect(catalog.getProducts(['MUG-2', 'GONE-9'])).resolves.toEqual([mug]);
  });

  it('waits the configured latency, so streaming can be seen in the demo', async () => {
    const catalog = createInMemoryCatalog([kettle], { latencyMs: 30 });
    const started = performance.now();
    await catalog.getProducts(['KETTLE-1']);
    expect(performance.now() - started).toBeGreaterThanOrEqual(25);
  });
});
