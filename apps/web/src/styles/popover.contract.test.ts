import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { type Rule, rulesOf } from '../../../../tooling/css';

const rules = rulesOf(readFileSync(join(import.meta.dirname, 'globals.css'), 'utf8'));
const declared = (rule: Rule | undefined, property: string) =>
  rule?.declarations.findLast((declaration) => declaration.property === property)?.value;
const popoverRules = rules.filter(({ selector }) => /\.popover(?![\w-])/.test(selector));
const base = popoverRules.find(
  ({ selector, conditions }) => selector === '.popover' && conditions.length === 0,
);

/**
 * A browser without the Popover API has no user-agent rule that hides a closed `[popover]`, so
 * the panel would sit in the page and its buttons in the tab order. Hidden by default and shown
 * only by `:popover-open` (a selector such a browser drops, rule and all), it never shows there.
 */
describe('the popover of @afa/ui in globals.css', () => {
  it('is hidden by default, wherever the Popover API is missing', () => {
    expect(declared(base, 'display')).toBe('none');
  });

  it('shows only through :popover-open, the state the browser sets when it opens it', () => {
    const shown = popoverRules
      .filter(({ declarations }) =>
        declarations.some(({ property, value }) => property === 'display' && value !== 'none'),
      )
      .map(({ selector, conditions }) => [...conditions, selector].join(' '));
    expect(shown).toEqual(['.popover:popover-open']);
  });

  it('keeps the open and close animation where the browser can run it', () => {
    const transition = declared(base, 'transition') ?? '';
    expect(transition).toMatch(/\bdisplay\b[^,]*\ballow-discrete\b/);
    expect(transition).toMatch(/\boverlay\b[^,]*\ballow-discrete\b/);
    expect(
      popoverRules.some(
        ({ selector, conditions }) =>
          selector === '.popover:popover-open' && conditions.includes('@starting-style'),
      ),
    ).toBe(true);
  });

  it('hides a trigger that could open nothing where the Popover API is missing', () => {
    const triggers = rules.filter(
      ({ selector, conditions }) =>
        selector === '[popovertarget]' &&
        conditions.join(' ') === '@supports not selector(:popover-open)',
    );
    expect(triggers.map((rule) => declared(rule, 'display'))).toEqual(['none']);
  });
});
