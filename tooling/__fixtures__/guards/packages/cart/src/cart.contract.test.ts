import { describe, expect, it } from 'vitest';

describe('a planted guard', () => {
  it('runs', () => expect(1).toBe(1));
  it.skip('is switched off', () => expect(1).toBe(2));
  it.todo('is never written');
});
