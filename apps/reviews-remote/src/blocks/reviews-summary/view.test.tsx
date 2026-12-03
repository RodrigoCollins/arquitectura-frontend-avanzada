import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { ReviewsSummaryView } from './view';

const props = {
  title: 'What cooks say',
  average: 4.6,
  count: 128,
  highlights: [{ quote: 'Boils in four <b>minutes</b>.', author: 'Lin' }],
};

describe('ReviewsSummaryView', () => {
  it('renders the average out of five, the count and each highlight with its author', () => {
    const html = renderToStaticMarkup(<ReviewsSummaryView props={props} />);
    expect(html).toContain('<h2>What cooks say</h2>');
    expect(html).toContain('4.6 out of 5, from 128 reviews');
    expect(html).toContain(
      '<blockquote class="testimonial__quote">Boils in four &lt;b&gt;minutes&lt;/b&gt;.</blockquote>',
    );
    expect(html).toContain('<figcaption class="testimonial__author">Lin</figcaption>');
  });

  it('says one review, not one reviews', () => {
    const html = renderToStaticMarkup(<ReviewsSummaryView props={{ ...props, count: 1 }} />);
    expect(html).toContain('from 1 review<');
  });

  it('renders no list without highlights', () => {
    const html = renderToStaticMarkup(<ReviewsSummaryView props={{ ...props, highlights: [] }} />);
    expect(html).not.toContain('<figure');
  });
});
