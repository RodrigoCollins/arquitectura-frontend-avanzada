import { Checkout } from '../../cart/checkout';

/**
 * The checkout (chapter 11). Not a page of the builder: the cart is the visitor's, so the server
 * renders the frame and the island fills it from the browser's sync engine.
 */
export default function CartPage() {
  return <Checkout />;
}

export const ensureStatic = 'navigation';
