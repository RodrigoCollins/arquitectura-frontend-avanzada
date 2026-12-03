'use client';

import { use, useEffect, useRef, useState } from 'react';
import { type AddAnswer, CartContext } from './cart-port';

const REASONS: Record<Exclude<AddAnswer, { ok: true }>['reason'], string> = {
  full: 'Your cart is full',
  limit: 'That is the most you can add',
  unavailable: 'The cart is not available right now',
};

/**
 * The block's client island. Its props are two strings, so it crosses the boundary as data, never
 * as a server module; the cart arrives through `CartContext`, a port the app's runtime provides.
 */
export function AddToCart({ productId, productName }: { productId: string; productName: string }) {
  const cart = use(CartContext);
  const [quantity, setQuantity] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  // Set once an add answers: a stored count read before it is older, and must not win.
  const added = useRef(false);

  useEffect(() => {
    if (cart === null) return;
    let current = true;
    void cart.quantityOf(productId).then((stored) => {
      if (current && !added.current) setQuantity(stored);
    });
    return () => {
      current = false;
    };
  }, [cart, productId]);

  async function add() {
    if (cart === null) return;
    // The port promises not to reject; a port that breaks the promise still shows a reason, not
    // an unhandled rejection from an event handler, which no error boundary catches.
    const answer: AddAnswer = await cart
      .add(productId)
      .catch(() => ({ ok: false, reason: 'unavailable' }) as const);
    added.current = true;
    if (answer.ok) {
      setQuantity(answer.quantity);
      setProblem(null);
    } else {
      setProblem(REASONS[answer.reason]);
    }
  }

  return (
    <div className="add-to-cart" data-product={productId}>
      <button
        type="button"
        aria-label={`Add ${productName} to cart`}
        disabled={cart === null}
        onClick={add}
      >
        Add to cart
      </button>
      <output aria-live="polite">{problem ?? (quantity === 0 ? '' : `${quantity} in cart`)}</output>
    </div>
  );
}
