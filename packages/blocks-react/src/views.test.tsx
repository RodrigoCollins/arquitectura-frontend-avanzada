import { exampleRegistry } from '@afa/registry/blocks';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { exampleViews, formatPrice, viewOf } from '.';

const render = async (type: (typeof exampleRegistry.types)[number], input: object) =>
  renderToStaticMarkup(await viewOf(exampleViews, type)(input as never));

describe('exampleViews', () => {
  it('has a view for every registered block type', () => {
    const missing = exampleRegistry.types.filter((type) => !(type in exampleViews));
    expect(
      missing,
      `Forgotten: step 6 of "Adding a block". Add its view to exampleViews in packages/blocks-react/src/index.ts: ${missing.join(', ')}`,
    ).toEqual([]);
  });

  it('renders a hero as a section heading, with its call to action as a link', async () => {
    const html = await render('hero', {
      props: { title: 'Winter sale', cta: { label: 'Shop', href: 'https://example.com/sale' } },
    });
    expect(html).toContain('<h2 class="hero__title">Winter sale</h2>');
    expect(html).toContain('<a class="hero__cta" href="https://example.com/sale">Shop</a>');
    expect(html).not.toContain('hero__subtitle');
  });

  it('renders a testimonial with the role of its author when there is one', async () => {
    const html = await render('testimonial', {
      props: { quote: 'Fast.', author: { name: 'Ada', role: 'CTO' } },
    });
    expect(html).toContain('<blockquote class="testimonial__quote">Fast.</blockquote>');
    expect(html).toContain('Ada<span>, CTO</span>');
  });

  it('renders the loaded products of a grid, each with its add-to-cart island', async () => {
    const html = await render('product-grid', {
      props: { columns: 2, productIds: ['A-1', 'GONE-1'] },
      data: {
        products: [{ id: 'A-1', name: 'Kettle', priceCents: 4990, currency: 'EUR' }],
        missing: ['GONE-1'],
      },
    });
    expect(html).toContain('data-columns="2"');
    expect(html).toContain('<span class="product__price">€49.90</span>');
    expect(html).toContain('aria-label="Add Kettle to cart"');
  });

  it('leaves out the products the catalog no longer has, counting them for monitoring', async () => {
    const html = await render('product-grid', {
      props: { columns: 2, productIds: ['A-1', 'GONE-1'] },
      data: {
        products: [{ id: 'A-1', name: 'Kettle', priceCents: 4990, currency: 'EUR' }],
        missing: ['GONE-1'],
      },
    });
    expect(html).not.toContain('GONE-1');
    expect(html.match(/<li /g)).toHaveLength(1);
    expect(html).toContain('<section class="product-grid" data-missing="1">');
  });

  it('marks nothing when every product is found', async () => {
    const html = await render('product-grid', {
      props: { columns: 2, productIds: ['A-1'] },
      data: {
        products: [{ id: 'A-1', name: 'Kettle', priceCents: 4990, currency: 'EUR' }],
        missing: [],
      },
    });
    expect(html).not.toContain('data-missing');
  });

  it('says so in a sentence, not an empty list, when no product is available', async () => {
    const html = await render('product-grid', {
      props: { title: 'Bestsellers', columns: 2, productIds: ['GONE-1'] },
      data: { products: [], missing: ['GONE-1'] },
    });
    expect(html).toContain('<h2 class="product-grid__title">Bestsellers</h2>');
    expect(html).not.toContain('<ul');
    expect(html).toContain(
      '<p class="product-grid__empty">These products are not available right now.</p>',
    );
  });
});

describe('formatPrice', () => {
  it('formats integer cents in the currency of the product', () => {
    expect(formatPrice(1999, 'USD')).toBe('$19.99');
    expect(formatPrice(5, 'EUR')).toBe('€0.05');
  });
});
