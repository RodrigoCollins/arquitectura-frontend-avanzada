import type { Props } from '@afa/registry';
import type { reviewsSummary } from './index';

/**
 * A Server Component: the host renders it on the server, with the host's React. Its classes are
 * the host's (`testimonial__*`): the remote ships no CSS (see "Planned" in AGENTS.md).
 */
export function ReviewsSummaryView({ props }: { props: Props<(typeof reviewsSummary)['schema']> }) {
  const { title, average, count, highlights } = props;
  return (
    <section className="reviews-summary" aria-label={title}>
      <h2>{title}</h2>
      <p>
        {average.toFixed(1)} out of 5, from {count} {count === 1 ? 'review' : 'reviews'}
      </p>
      {highlights.map(({ quote, author }) => (
        <figure key={`${author}:${quote}`} className="testimonial">
          <blockquote className="testimonial__quote">{quote}</blockquote>
          <figcaption className="testimonial__author">{author}</figcaption>
        </figure>
      ))}
    </section>
  );
}
