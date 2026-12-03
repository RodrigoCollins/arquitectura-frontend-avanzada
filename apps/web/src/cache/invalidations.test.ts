import { describe, expect, it } from 'vitest';
import { INVALIDATIONS, invalidationGaps, scopesExpiredBy } from './invalidations';
import { CACHE_SCOPES } from './scopes';
import { TAG_FAMILIES } from './tags';

const contract = { families: TAG_FAMILIES, scopes: CACHE_SCOPES, invalidations: INVALIDATIONS };

describe('the invalidation graph', () => {
  it('has no gap: every family a scope carries is expired, or says why not', () => {
    expect(
      invalidationGaps(contract),
      'Forgotten: step 3 of "Adding a cache scope" (AGENTS.md, "Cache tags")',
    ).toEqual([]);
  });

  it('answers which cache scopes a mutation reaches', () => {
    expect(scopesExpiredBy(contract, 'publishBlock')).toEqual(['getPage', 'loadBlockData']);
    expect(scopesExpiredBy(contract, 'catalogChanged')).toEqual(['loadBlockData']);
  });
});

describe('invalidationGaps', () => {
  const families = {
    page: { covers: 'a page', owner: 'content' },
    price: { covers: 'a price', owner: 'pricing' },
    stock: { covers: 'a stock level', owner: 'warehouse', unexpiredBecause: 'it is never cached' },
  };

  it('names a family a scope carries and no mutation expires', () => {
    expect(
      invalidationGaps({
        families,
        scopes: { getPage: { families: ['page', 'price'] } },
        invalidations: { publish: { expires: ['page'] } },
      }),
    ).toEqual([
      'family "price" is carried by getPage and expired by no mutation: declare the mutation in INVALIDATIONS, or write why in unexpiredBecause',
      'family "stock" is carried by no cache scope: tag the scope that holds its data, or remove the family',
    ]);
  });

  it('names a mutation that expires a family no scope carries, and a reason that went stale', () => {
    expect(
      invalidationGaps({
        families,
        scopes: { getPage: { families: ['page', 'stock'] } },
        invalidations: {
          publish: { expires: ['page', 'price'] },
          restock: { expires: ['stock'] },
        },
      }),
    ).toEqual([
      'mutation "publish" expires family "price", which no cache scope carries: it expires nothing',
      'family "price" is carried by no cache scope: tag the scope that holds its data, or remove the family',
      'family "stock" is expired by restock and still says why it is not: remove unexpiredBecause',
    ]);
  });
});
