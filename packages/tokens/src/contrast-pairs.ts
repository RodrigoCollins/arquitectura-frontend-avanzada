import type { TokenName } from '../generated/tokens.ts';

/**
 * The text and background pairs the app actually uses, with the WCAG 2.2 AA minimum of each: 4.5
 * for text (1.4.3), 3 for a mark that is not text (1.4.11). Typed against the generated names, so
 * a renamed token is a type error here. A new pair of colours in `globals.css` adds a row.
 */
export const CONTRAST_PAIRS: readonly (readonly [
  foreground: TokenName,
  background: TokenName,
  minimum: 4.5 | 3,
])[] = [
  ['colorInk', 'colorCanvas', 4.5],
  ['colorInk', 'colorWorkspace', 4.5],
  ['colorInkMuted', 'colorCanvas', 4.5],
  ['colorInkMuted', 'colorWorkspace', 4.5],
  ['colorOnSelect', 'colorSelect', 4.5],
  ['colorSelect', 'colorCanvas', 4.5],
  ['colorWarn', 'colorCanvas', 4.5],
  ['colorAccent', 'colorCanvas', 3],
  ['colorAccent', 'colorWorkspace', 3],
];
