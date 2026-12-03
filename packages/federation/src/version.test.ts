import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { parseVersion, satisfies } from './version';

const part = fc.integer({ min: 0, max: 99 });
const version = fc.tuple(part, part, part).map(([a, b, c]) => `${a}.${b}.${c}`);

describe('parseVersion', () => {
  it.each(['19.3.1', '0.0.0', '4.6.7'])('reads %s', (text) => {
    expect(parseVersion(text)?.join('.')).toBe(text);
  });

  it.each([
    '19.3',
    'v19.3.1',
    '19.3.1-rc.1',
    '19.03.1',
    ' 19.3.1',
    '1.2.3.4',
    19,
    null,
    '9007199254740993.0.0',
  ])('refuses %s: a version is three plain numbers', (text) => {
    expect(parseVersion(text)).toBeNull();
  });
});

describe('satisfies', () => {
  it.each([
    ['19.3.1', '^19.3.0', true],
    ['19.9.0', '^19.3.0', true],
    ['19.2.9', '^19.3.0', false],
    ['20.0.0', '^19.3.0', false],
    ['0.4.2', '^0.4.0', true],
    ['0.5.0', '^0.4.0', false],
    ['0.0.4', '^0.0.3', false],
    ['4.6.9', '~4.6.7', true],
    ['4.7.0', '~4.6.7', false],
    ['4.6.7', '4.6.7', true],
    ['4.6.8', '4.6.7', false],
  ])('%s against %s is %s', (candidate, range, expected) => {
    expect(satisfies(candidate, range)).toBe(expected);
  });

  it.each(['*', '>=19', '19.x', '^19.3.0 || ^20.0.0', 'latest', ''])(
    'answers null for a range it does not read (%s): the caller fails closed',
    (range) => {
      expect(satisfies('19.3.1', range)).toBeNull();
    },
  );

  it('every version satisfies its own caret, tilde and exact range', () => {
    fc.assert(
      fc.property(version, (text) => {
        expect([
          satisfies(text, `^${text}`),
          satisfies(text, `~${text}`),
          satisfies(text, text),
        ]).toEqual([true, true, true]);
      }),
    );
  });

  it('a caret range of a major above 0 never crosses the major', () => {
    fc.assert(
      fc.property(version, version, (a, b) => {
        const major = (text: string) => Number(text.split('.')[0]);
        fc.pre(major(a) > 0);
        if (satisfies(b, `^${a}`)) expect(major(b)).toBe(major(a));
      }),
    );
  });
});
