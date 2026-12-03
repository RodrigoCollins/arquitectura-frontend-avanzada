import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { Checkout } from './checkout';

vi.mock('../app/actions', () => ({ quoteCart: vi.fn() }));

describe('Checkout', () => {
  it('renders a note, not a cart, on the server: the cart lives in the browser', () => {
    const html = renderToStaticMarkup(<Checkout />);
    expect(html).toContain('Loading your cart');
    expect(html).not.toContain('Subtotal');
  });
});
