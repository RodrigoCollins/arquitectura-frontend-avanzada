import fc from 'fast-check';
import { VALID_PROPS } from '../__testing__/valid-props';
import { hero } from '../blocks/hero';
import { testimonial } from '../blocks/testimonial';
import { blockContract } from './block-contract';

// The suite on the registry's own blocks: what a remote's tests run on theirs.
const examplesOf = (type: string) => VALID_PROPS[type] ?? { 1: fc.constant({}) };

blockContract(testimonial, {
  valid: examplesOf('testimonial'),
  invalid: [{}, { quote: '', author: { name: 'A' } }, { quote: 'Q', author: 'A single string' }],
});

blockContract(hero, {
  valid: examplesOf('hero'),
  invalid: [{ title: '' }, { title: 'T', cta: { label: 'Go', href: 'javascript:alert(1)' } }],
});
