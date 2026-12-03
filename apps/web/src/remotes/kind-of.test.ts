import { describe, expect, it } from 'vitest';
import { kindOf } from './kind-of';

class Leaky extends Error {
  override name = 'token=abc';
}

describe('kindOf', () => {
  it.each([
    ['a TypeError', new TypeError('secret'), 'TypeError'],
    [
      'a system error, by its code',
      Object.assign(new Error('open /srv/secret'), { code: 'ENOENT' }),
      'ENOENT',
    ],
    ['an error whose name the thrower wrote', new Leaky('x'), 'Error'],
    ['a string', 'token=abc', 'string'],
    [
      'a proxy whose prototype trap throws',
      new Proxy(
        {},
        {
          getPrototypeOf: () => {
            throw new Error('trap');
          },
        },
      ),
      'unknown',
    ],
  ])('names %s without its message', (_, error, kind) => {
    expect(kindOf(error)).toBe(kind);
  });
});
