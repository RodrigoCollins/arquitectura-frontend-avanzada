import { describe, expect, it } from 'vitest';
import {
  colourLiteralsIn,
  customPropertyCycles,
  inlineStylesOf,
  NAMED_COLOURS,
  rulesOf,
} from './css';

describe('rulesOf', () => {
  it('reads each rule with its selector, its enclosing at-rules and its declarations', () => {
    const css = `
      /* a comment { with: braces; } */
      :root { --a: 1px; color: var(--a) }
      @media (min-width: 1px) {
        @supports selector(:popover-open) {
          .b:popover-open { display: block; content: "};" }
        }
      }
    `;
    expect(rulesOf(css)).toEqual([
      {
        selector: ':root',
        conditions: [],
        declarations: [
          { property: '--a', value: '1px' },
          { property: 'color', value: 'var(--a)' },
        ],
      },
      {
        selector: '.b:popover-open',
        conditions: ['@media (min-width: 1px)', '@supports selector(:popover-open)'],
        declarations: [
          { property: 'display', value: 'block' },
          { property: 'content', value: '"};"' },
        ],
      },
    ]);
  });

  it('keeps a multi-line value whole, with its commas', () => {
    const [rule] = rulesOf(
      '.a {\n  transition:\n    opacity 1s,\n    display 1s allow-discrete;\n}',
    );
    expect(rule?.declarations).toEqual([
      { property: 'transition', value: 'opacity 1s,\n    display 1s allow-discrete' },
    ]);
  });
});

describe('customPropertyCycles', () => {
  const cycles = (css: string) => customPropertyCycles(rulesOf(css));

  it('finds a property that references itself, the guaranteed-invalid value of CSS', () => {
    expect(cycles(':root { --face: var(--font), var(--face); }')).toEqual([['--face', '--face']]);
  });

  it('finds a cycle through other properties, across rules, fallbacks included', () => {
    const css =
      ':root { --a: var(--b); } .x { --b: var(--missing, var(--c)); } .y { --c: var(--a); }';
    expect(cycles(css)).toEqual([['--a', '--b', '--c', '--a']]);
  });

  it('reports each cycle once and accepts chains that end', () => {
    const css = ':root { --a: var(--b); --b: var(--a); --c: var(--d); --d: 1px; }';
    expect(cycles(css)).toEqual([['--a', '--b', '--a']]);
  });
});

describe('colourLiteralsIn', () => {
  it('finds hex colours, colour functions and every CSS named colour, in any case', () => {
    expect(colourLiteralsIn('1px solid #fff')).toEqual(['#fff']);
    expect(colourLiteralsIn('0 0 1px rgb(0 0 0 / 50%), oklch(0.5 0.1 200)')).toEqual([
      'rgb(',
      'oklch(',
    ]);
    expect(colourLiteralsIn('red')).toEqual(['red']);
    expect(colourLiteralsIn('1px solid RebeccaPurple')).toEqual(['RebeccaPurple']);
    expect(colourLiteralsIn('CanvasText')).toEqual(['CanvasText']);
  });

  it('knows the 148 named colours of CSS Color 4', () => {
    expect(NAMED_COLOURS.size).toBe(148);
    expect(NAMED_COLOURS).toContain('lightgoldenrodyellow');
  });

  it('allows the keywords that choose no colour, and names inside tokens and strings', () => {
    expect(
      colourLiteralsIn(
        'transparent currentColor inherit var(--color-red) var(--palette-white) "black"',
      ),
    ).toEqual([]);
    expect(colourLiteralsIn('opacity var(--duration-calm), display 1s allow-discrete')).toEqual([]);
  });
});

describe('inlineStylesOf', () => {
  it('returns the string values of each style={{ … }} of a TSX module', () => {
    // biome-ignore-start lint/suspicious/noTemplateCurlyInString: the text of a TSX module
    const tsx = [
      '<p style={{ color: "red", padding: 4 }}>a</p>',
      "<div style={{ border: `1px solid ${x}`, inset: { a: 'b' }.a }} className='blue' />",
    ].join('\n');
    expect(inlineStylesOf(tsx)).toEqual([
      { line: 1, value: 'red' },
      { line: 2, value: '1px solid ${x}' },
      { line: 2, value: 'b' },
    ]);
    // biome-ignore-end lint/suspicious/noTemplateCurlyInString: the text of a TSX module
  });
});
