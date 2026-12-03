import { describe, expect, it } from 'vitest';
import { visitorWordsIn } from './scopes';

describe('visitorWordsIn', () => {
  it.each([
    ['cartId', ['cart']],
    ['USER_ID', ['user']],
    ['customerEmail', ['customer', 'email']],
    ['authToken', ['auth', 'token']],
    ['deviceId', ['device']],
    ['slug', []],
    ['showFallbacks', []],
  ])('finds the words of %s that name a visitor', (name, words) => {
    expect(visitorWordsIn(name)).toEqual(words);
  });
});
