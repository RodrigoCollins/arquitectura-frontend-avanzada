import type { PriceList } from './ports';
import type { Price } from './pricing';

/** A price list fixed when it is made: the fake of the tests, or a snapshot shipped with a build. */
export function staticPriceList(prices: readonly Price[]): PriceList {
  const bySku = new Map<string, Price>();
  for (const price of prices) if (!bySku.has(price.sku)) bySku.set(price.sku, { ...price });
  return {
    async pricesOf(skus) {
      return [...new Set(skus)].flatMap((sku) => {
        const price = bySku.get(sku);
        return price === undefined ? [] : [{ ...price }];
      });
    },
  };
}
