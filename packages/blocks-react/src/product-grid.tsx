import type { productGrid } from '@afa/registry/blocks/product-grid';
import { AddToCart } from './add-to-cart';
import type { BlockView } from './views';

/** Formats integer cents; the currency comes from the catalog, so the format follows it. */
export function formatPrice(cents: number, currency: string): string {
  return new Intl.NumberFormat('en', { style: 'currency', currency }).format(cents / 100);
}

/**
 * The products the catalog still has, in the order of the props. A product it no longer has is
 * left out (a visitor cannot buy it) and counted in `data-missing`, for monitoring and devtools;
 * when none is left, one sentence replaces an empty list.
 */
export const ProductGridView: BlockView<typeof productGrid> = ({ props, data }) => (
  <section
    className="product-grid"
    data-missing={data.missing.length === 0 ? undefined : data.missing.length}
  >
    {props.title === undefined ? null : <h2 className="product-grid__title">{props.title}</h2>}
    {data.products.length === 0 ? (
      <p className="product-grid__empty">These products are not available right now.</p>
    ) : (
      <ul className="product-grid__list" data-columns={props.columns}>
        {data.products.map((product) => (
          <li key={product.id} className="product">
            <span className="product__name">{product.name}</span>
            <span className="product__price">
              {formatPrice(product.priceCents, product.currency)}
            </span>
            <AddToCart productId={product.id} productName={product.name} />
          </li>
        ))}
      </ul>
    )}
  </section>
);
