'use client';

import { CartContext } from '@afa/blocks-react/cart';
import { cartCommands } from '@afa/cart';
import { type ReactNode, useState } from 'react';
import { cartPortOf } from './cart-port';
import { webStorageCartRepository } from './web-storage-cart-repository';

/**
 * The composition root of the browser runtime: the cart domain over `localStorage`, given to the
 * islands through `CartContext`. A visitor's cart lives in their browser, so every page of the
 * builder stays static. Made once per mount; the storage is read only when an island calls.
 */
export function BrowserCart({ children }: { children: ReactNode }) {
  const [cart] = useState(() =>
    cartPortOf(cartCommands({ carts: webStorageCartRepository(() => window.localStorage) })),
  );
  return <CartContext value={cart}>{children}</CartContext>;
}
