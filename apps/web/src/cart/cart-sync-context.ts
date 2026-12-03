import { createContext } from 'react';
import type { CartSync } from './browser-sync';

/**
 * The browser's sync engine, for the islands of this app that show the whole cart (the
 * checkout). `null` until the browser root has built it, and on the server.
 */
export const CartSyncContext = createContext<CartSync | null>(null);
