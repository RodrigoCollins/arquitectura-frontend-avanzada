'use client';

import { CartContext, type CartPort } from '@afa/blocks-react/cart';
import type { Clock } from '@afa/sync';
import { type ReactNode, useEffect, useState } from 'react';
import { syncCart } from '../app/actions';
import { browserCartSync, type CartSync } from './browser-sync';
import { cartPortOf } from './cart-port';
import { CartSyncContext } from './cart-sync-context';

const browserClock: Clock = {
  now: () => Date.now(),
  after: (ms, run) => {
    const timer = window.setTimeout(run, ms);
    return () => window.clearTimeout(timer);
  },
};

/**
 * The composition root of the browser runtime: the cart's sync engine over `localStorage` and
 * the `syncCart` action, given to the islands through two contexts (the add-to-cart port, the
 * engine for the checkout). Built after hydration, never on the server: the server render has no
 * storage, and the pages stay static. It pulls the server's cart when it starts, when the
 * browser goes back online and when the tab becomes visible again.
 */
export function BrowserCart({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState<{ readonly engine: CartSync; readonly port: CartPort } | null>(
    null,
  );

  useEffect(() => {
    const { engine } = browserCartSync({
      storage: () => window.localStorage,
      syncCart,
      clock: browserClock,
      random: Math.random,
      newId: () => crypto.randomUUID(),
    });
    setCart({ engine, port: cartPortOf(engine) });
    const sync = () => {
      if (document.visibilityState === 'visible') engine.sync();
    };
    sync();
    window.addEventListener('online', sync);
    document.addEventListener('visibilitychange', sync);
    return () => {
      window.removeEventListener('online', sync);
      document.removeEventListener('visibilitychange', sync);
      engine.stop();
    };
  }, []);

  return (
    <CartContext value={cart?.port ?? null}>
      <CartSyncContext value={cart?.engine ?? null}>{children}</CartSyncContext>
    </CartContext>
  );
}
