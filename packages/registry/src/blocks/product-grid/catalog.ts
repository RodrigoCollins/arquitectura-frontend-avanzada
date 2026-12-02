/** A product as the grid shows it. Plain data: it crosses a cache and the RSC boundary. */
export interface Product {
  readonly id: string;
  readonly name: string;
  readonly priceCents: number;
  /** ISO 4217 code, e.g. `EUR`. */
  readonly currency: string;
}

/**
 * The port the product-grid loader reads through. The registry defines it; the app supplies an
 * adapter (an in-memory catalog in the companion app, a commerce API in production).
 */
export interface ProductCatalog {
  /** The products it knows among `ids`, in any order; unknown ids are left out. */
  getProducts(ids: readonly string[]): Promise<readonly Product[]>;
}
