import { describe, expect, it } from 'vitest';

describe('a planted guard', () => {
  it('runs', () => expect(1).toBe(1));
  it.skip('is switched off', () => expect(1).toBe(2));
  it.todo('is never written');
});

describe('more ways to switch a guard off', () => {
  it.concurrent
    .skip('in parallel', () => {});
  it.fails('inverted', () => expect(1).toBe(2));
});
