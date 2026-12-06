import { describe, expect, it } from 'vitest';
import { ratchetFindings } from './ratchet';

const FILE = 'tooling/ratchet.json';

describe('ratchetFindings: a count that may only go down', () => {
  it('is quiet when every count is what the ratchet holds', () => {
    expect(ratchetFindings({ 'block-component': 3 }, { 'block-component': 3 }, FILE)).toEqual([]);
  });

  it('fails a count over the ratchet: something new uses the old path', () => {
    expect(ratchetFindings({ 'block-component': 4 }, { 'block-component': 3 }, FILE)).toEqual([
      'block-component: 4, over the 3 the ratchet allows. A change added to what this metric counts: use the new path (npm run fitness lists each one)',
    ]);
  });

  it('fails a count under the ratchet, with the number to write: the ratchet follows the code down', () => {
    expect(ratchetFindings({ 'block-component': 1 }, { 'block-component': 3 }, FILE)).toEqual([
      'block-component: 1, under the 3 the ratchet allows. Lower it to 1 in tooling/ratchet.json, in the commit that removed them',
    ]);
  });

  it('names a metric the ratchet does not hold, and a line no metric measures', () => {
    expect(ratchetFindings({ a: 0 }, { b: 2 }, FILE)).toEqual([
      'a: measured, and not in tooling/ratchet.json. Add it with its count, 0',
      'b: in tooling/ratchet.json, and nothing measures it. Remove the line with the metric',
    ]);
  });

  // `!(a <= b)`, as in chapter 12: a count that is not a number fails instead of passing.
  it('fails a count that is not a whole number', () => {
    expect(ratchetFindings({ a: Number.NaN }, { a: 3 }, FILE)).toEqual(['a: NaN is not a count']);
    expect(ratchetFindings({ a: 2 }, { a: -1 }, FILE)).toEqual([
      'a: the ratchet holds -1, which is not a count',
    ]);
  });
});
