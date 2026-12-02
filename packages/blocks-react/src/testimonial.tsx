import type { testimonial } from '@afa/registry/blocks/testimonial';
import type { BlockView } from './views';

export const TestimonialView: BlockView<typeof testimonial> = ({ props }) => (
  <figure className="testimonial">
    <blockquote className="testimonial__quote">{props.quote}</blockquote>
    <figcaption className="testimonial__author">
      {props.author.name}
      {props.author.role === undefined ? null : <span>, {props.author.role}</span>}
    </figcaption>
  </figure>
);
