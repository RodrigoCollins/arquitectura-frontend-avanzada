import type { hero } from '@afa/registry/blocks/hero';
import type { BlockView } from './views';

export const HeroView: BlockView<typeof hero> = ({ props }) => (
  <section className="hero">
    <h2 className="hero__title">{props.title}</h2>
    {props.subtitle === undefined ? null : <p className="hero__subtitle">{props.subtitle}</p>}
    {props.cta === undefined ? null : (
      <a className="hero__cta" href={props.cta.href}>
        {props.cta.label}
      </a>
    )}
  </section>
);
