'use client';

import { useState } from 'react';

/**
 * The only client island of the page: everything else stays on the server. Its props are two
 * strings, so it crosses the boundary as data, never as a server module.
 */
export function AddToCart({ productId, productName }: { productId: string; productName: string }) {
  const [count, setCount] = useState(0);
  return (
    <div className="add-to-cart" data-product={productId}>
      <button
        type="button"
        aria-label={`Add ${productName} to cart`}
        onClick={() => setCount((current) => current + 1)}
      >
        Add to cart
      </button>
      <output aria-live="polite">{count === 0 ? '' : `${count} in cart`}</output>
    </div>
  );
}
