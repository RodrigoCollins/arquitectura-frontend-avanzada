import type { Price, PriceList } from '@afa/cart';
import type { KeyValueStore } from './kv';

/** Where the catalog publishes each price for the edge: one JSON `Price` per SKU. */
export const priceKey = (sku: string) => `price:${sku}`;

function priceFrom(sku: string, text: string | null): Price | null {
  if (text === null) return null;
  let record: unknown;
  try {
    record = JSON.parse(text);
  } catch {
    return null;
  }
  if (typeof record !== 'object' || record === null) return null;
  const { sku: stored, name, unitCents, currency } = record as Record<string, unknown>;
  if (stored !== sku || typeof name !== 'string' || typeof currency !== 'string') return null;
  if (typeof unitCents !== 'number') return null;
  // The domain checks the amount and the currency again before it adds anything up.
  return { sku, name, unitCents, currency };
}

/** The edge runtime's price list: the prices the catalog published to the key-value store. */
export function kvPriceList(kv: KeyValueStore): PriceList {
  return {
    async pricesOf(skus) {
      const unique = [...new Set(skus)];
      const texts = await Promise.all(unique.map((sku) => kv.get(priceKey(sku))));
      return unique.flatMap((sku, index) => {
        const price = priceFrom(sku, texts[index] ?? null);
        return price === null ? [] : [price];
      });
    },
  };
}
