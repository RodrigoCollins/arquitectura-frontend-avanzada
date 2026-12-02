import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { isPlainData } from './plain-data';

describe('isPlainData', () => {
  it.each([
    ['a string', 'x'],
    ['a number', 1.5],
    ['a boolean', false],
    ['null', null],
    ['undefined', undefined],
    ['an array', [1, 'a', null]],
    ['a nested object', { a: { b: [{ c: 'd' }] } }],
    [
      'the same object twice, not a cycle',
      (() => {
        const shared = { a: 1 };
        return { left: shared, right: shared };
      })(),
    ],
  ])('accepts %s', (_, value) => {
    expect(isPlainData(value)).toBe(true);
  });

  const cyclic: Record<string, unknown> = {};
  cyclic['self'] = cyclic;
  class Point {
    x = 1;
  }

  it.each([
    ['a function', () => 1],
    ['a symbol', Symbol('s')],
    ['a bigint', 1n],
    ['a Date', new Date(0)],
    ['a Map', new Map()],
    ['a class instance', new Point()],
    ['a null-prototype object', Object.create(null)],
    ['a getter', Object.defineProperty({}, 'x', { enumerable: true, get: () => 1 })],
    ['a symbol key', { [Symbol('k')]: 1 }],
    ['a cycle', cyclic],
    ['a function deep inside', { a: [{ b: () => 1 }] }],
    [
      'a proxy whose traps throw',
      new Proxy(
        {},
        {
          ownKeys() {
            throw new Error('trap');
          },
        },
      ),
    ],
  ])('rejects %s', (_, value) => {
    expect(isPlainData(value)).toBe(false);
  });

  it('accepts what JSON round-trips unchanged', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        expect(isPlainData(value)).toBe(true);
      }),
    );
  });
});
