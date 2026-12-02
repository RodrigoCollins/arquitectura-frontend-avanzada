import { describe, expect, it } from 'vitest';
import { customPropertyCycles, rulesOf } from './css';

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
