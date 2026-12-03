import { describe, expect, it } from 'vitest';
import type { PriceList } from '../ports';
import type { Price } from '../pricing';

const MUG: Price = { sku: 'MUG-2', name: 'Enamel mug', unitCents: 1450, currency: 'EUR' };
const PAN: Price = { sku: 'PAN-3', name: 'Carbon steel pan', unitCents: 5900, currency: 'EUR' };
const KETTLE: Price = { sku: 'KETTLE-1', name: 'Kettle', unitCents: 6490, currency: 'EUR' };

const bySku = (prices: readonly Price[]) => [...prices].sort((a, b) => (a.sku < b.sku ? -1 : 1));

/**
 * The behaviour every `PriceList` adapter shares. `make` receives the prices the catalog behind
 * the adapter holds, and seeds that catalog with them.
 */
export function priceListContract(
  name: string,
  make: (prices: readonly Price[]) => PriceList | Promise<PriceList>,
): void {
  describe(`${name} meets the PriceList contract`, () => {
    it('answers the prices it holds among the SKUs asked, as they were seeded', async () => {
      const prices = await make([MUG, PAN, KETTLE]);
      expect(bySku(await prices.pricesOf(['PAN-3', 'MUG-2']))).toEqual([MUG, PAN]);
    });

    it('leaves out a SKU it does not hold', async () => {
      const prices = await make([MUG]);
      expect(await prices.pricesOf(['MUG-2', 'GONE-9'])).toEqual([MUG]);
    });

    it('answers nothing when asked for nothing', async () => {
      expect(await (await make([MUG])).pricesOf([])).toEqual([]);
    });

    it('answers only the SKUs asked for, and a fresh copy each time', async () => {
      const prices = await make([MUG, PAN]);
      const [first] = await prices.pricesOf(['MUG-2']);
      expect(first).toEqual(MUG);
      if (first !== undefined) (first as { unitCents: number }).unitCents = 1;
      expect(await prices.pricesOf(['MUG-2'])).toEqual([MUG]);
    });

    it('answers a SKU once, even when asked for it twice', async () => {
      expect(await (await make([MUG])).pricesOf(['MUG-2', 'MUG-2'])).toEqual([MUG]);
    });
  });
}
