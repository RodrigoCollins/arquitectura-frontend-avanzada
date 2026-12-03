import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { AddToCart } from './add-to-cart';
import { CartContext, type CartPort } from './cart-port';

const port: CartPort = {
  quantityOf: async () => 0,
  add: async () => ({ ok: true, quantity: 1 }),
};

describe('AddToCart', () => {
  it('takes its cart from the context: the island depends on a port, never on a store', () => {
    const html = renderToStaticMarkup(
      <CartContext value={port}>
        <AddToCart productId="MUG-2" productName="Enamel mug" />
      </CartContext>,
    );
    expect(html).toContain('aria-label="Add Enamel mug to cart"');
    expect(html).not.toContain('disabled');
  });

  it('renders a disabled button when no runtime provides a cart', () => {
    const html = renderToStaticMarkup(<AddToCart productId="MUG-2" productName="Enamel mug" />);
    expect(html).toContain('disabled=""');
  });
});
