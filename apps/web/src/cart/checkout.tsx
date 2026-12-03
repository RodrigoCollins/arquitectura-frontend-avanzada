'use client';

import { type CartLine, MAX_QUANTITY } from '@afa/cart';
import {
  use,
  useEffect,
  useMemo,
  useOptimistic,
  useState,
  useSyncExternalStore,
  useTransition,
} from 'react';
import { quoteCart } from '../app/actions';
import { CartSyncContext } from './cart-sync-context';
import {
  type CheckoutQuote,
  EMPTY_QUOTE,
  estimate,
  latestOnly,
  rejectionMessage,
  settleQuote,
} from './checkout-state';

const NO_LINES: readonly CartLine[] = [];
const noStore = () => () => undefined;

const money = (cents: number, currency: string | null) =>
  currency === null
    ? `${(cents / 100).toFixed(2)}`
    : new Intl.NumberFormat('en', { style: 'currency', currency }).format(cents / 100);

/**
 * The checkout: the browser's lines (client state, from the sync engine) priced by the server
 * (server state, from `quoteCart`). While the server prices a change, `useOptimistic` shows the
 * browser's estimate; when the request ends, React drops it and shows what `settleQuote` kept:
 * the server's quote, or the reason it failed beside a quote still marked as an estimate. Changes
 * the server rolled back are listed.
 */
export function Checkout() {
  const engine = use(CartSyncContext);
  const view = useSyncExternalStore(
    engine?.subscribe ?? noStore,
    () => engine?.view() ?? null,
    () => null,
  );
  // Keyed by content: a sync answer brings the same lines in a new array, and must not reprice.
  const linesKey = JSON.stringify(view?.state ?? NO_LINES);
  const lines = useMemo(() => JSON.parse(linesKey) as readonly CartLine[], [linesKey]);

  const [confirmed, setConfirmed] = useState<CheckoutQuote>(EMPTY_QUOTE);
  const [shown, showEstimate] = useOptimistic(confirmed, estimate);
  const [pricing, startTransition] = useTransition();

  const price = useMemo(
    () =>
      latestOnly(
        (next: readonly CartLine[]) => quoteCart({ lines: next }),
        (answer, next) =>
          startTransition(() => setConfirmed((current) => settleQuote(current, next, answer))),
      ),
    [],
  );

  useEffect(() => {
    if (engine === null) return;
    startTransition(async () => {
      showEstimate(lines);
      await price(lines);
    });
  }, [engine, lines, price, showEstimate]);

  if (engine === null || view === null) return <p className="checkout__note">Loading your cart…</p>;

  const set = (sku: string, quantity: number) => engine.mutate({ kind: 'set', sku, quantity });
  const { quote } = shown;
  const waiting = view.pending.length;

  return (
    <section className="checkout" aria-labelledby="checkout-title" aria-busy={pricing}>
      <h1 id="checkout-title">Your cart</h1>
      {lines.length === 0 ? <p className="checkout__note">Your cart is empty.</p> : null}
      <ul className="checkout__lines">
        {lines.map(({ sku, quantity }) => {
          const line = quote?.lines.find((priced) => priced.sku === sku);
          return (
            <li key={sku} className="checkout__line">
              <span className="checkout__name">{line?.name ?? sku}</span>
              <button
                type="button"
                aria-label={`One less ${line?.name ?? sku}`}
                onClick={() => set(sku, quantity - 1)}
              >
                −
              </button>
              <output aria-label={`Quantity of ${line?.name ?? sku}`}>{quantity}</output>
              <button
                type="button"
                aria-label={`One more ${line?.name ?? sku}`}
                disabled={quantity >= MAX_QUANTITY}
                onClick={() => set(sku, quantity + 1)}
              >
                +
              </button>
              <span className="checkout__cents">
                {line ? money(line.lineCents, quote?.currency ?? null) : '…'}
              </span>
            </li>
          );
        })}
      </ul>
      <p className="checkout__subtotal" aria-live="polite">
        Subtotal:{' '}
        {quote === null
          ? '…'
          : `${shown.estimated ? '≈ ' : ''}${money(quote.subtotalCents, quote.currency)}`}
      </p>
      <p className="checkout__note" aria-live="polite">
        {shown.problem ??
          (view.failures > 0
            ? `Offline: ${waiting} change${waiting === 1 ? '' : 's'} waiting`
            : waiting > 0
              ? 'Saving…'
              : 'Saved')}
      </p>
      {view.resets > 0 ? (
        <p className="checkout__note" role="alert">
          The server lost this cart and started it again: check what it holds.
        </p>
      ) : null}
      {view.rejections.length > 0 ? (
        <ul className="checkout__rollbacks" aria-label="Changes undone">
          {view.rejections.map(({ mutation, error }) => (
            <li key={`${mutation.clientId}:${mutation.seq}`}>
              {mutation.payload.kind === 'add' ? 'Adding' : 'Changing'} {mutation.payload.sku} was
              undone: {rejectionMessage(error)}
            </li>
          ))}
        </ul>
      ) : null}
    </section>
  );
}
