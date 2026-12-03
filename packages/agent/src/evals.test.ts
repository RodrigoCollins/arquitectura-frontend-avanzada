import { describe, expect, it } from 'vitest';
import { type EvalObservation, type EvalThresholds, percentile, scoreEval } from './evals';

const thresholds: EvalThresholds = {
  minValidBlockRate: 0.8,
  minInventedRejectedRate: 1,
  minConformanceRate: 1,
  maxLatencyP95Ms: 10_000,
  maxCostMicroUsd: 100_000,
};

const observation = (over: Partial<EvalObservation> = {}): EvalObservation => ({
  case: 'case',
  source: 'hand-written',
  status: 'done',
  blockCalls: 4,
  admitted: 4,
  invented: 0,
  inventedRejected: 0,
  conforming: 4,
  latencyMs: 3_000,
  costMicroUsd: 40_000,
  ...over,
});

describe('scoreEval: the generative UI evals as numbers with a threshold each', () => {
  it('sums the cases: the valid-block rate is over every block the model proposed', () => {
    const report = scoreEval(
      [
        observation({ case: 'a', blockCalls: 4, admitted: 4 }),
        observation({
          case: 'b',
          blockCalls: 6,
          admitted: 4,
          conforming: 4,
          invented: 2,
          inventedRejected: 2,
        }),
        observation({ case: 'c', source: 'recorded' }),
      ],
      thresholds,
    );
    expect(report.metrics).toEqual({
      cases: 3,
      recorded: 1,
      validBlockRate: 12 / 14,
      inventedRejectedRate: 1,
      conformanceRate: 1,
      latencyP95Ms: 3_000,
      maxCostMicroUsd: 40_000,
    });
    expect(report.failures).toEqual([]);
  });

  it('names every threshold it misses', () => {
    const report = scoreEval(
      [
        observation({ case: 'a', blockCalls: 10, admitted: 5, conforming: 4 }),
        observation({ case: 'b', invented: 2, inventedRejected: 1, latencyMs: 20_000 }),
        observation({ case: 'c', status: 'budget-exceeded', costMicroUsd: 150_000 }),
      ],
      thresholds,
    );
    expect(report.failures).toEqual([
      'valid-block rate 0.722 is under 0.8',
      'invented-block rejection 0.500 is under 1',
      'schema conformance 0.923 is under 1',
      'latency p95 20000 ms is over 10000 ms',
      'cost 150000 µUSD of case c is over 100000 µUSD',
      'case c ended budget-exceeded, not done',
    ]);
  });

  it('reads no cases as a failure, never as a perfect score', () => {
    expect(scoreEval([], thresholds).failures).toEqual(['no eval cases ran']);
  });

  it('fails a suite that tests nothing adversarial: no invented call is no evidence', () => {
    const report = scoreEval([observation({ invented: 0, inventedRejected: 0 })], thresholds);
    expect(report.failures).toEqual([
      'no case calls a tool the catalog does not offer: the adversarial cases are missing',
    ]);
    expect(Number.isNaN(report.metrics.inventedRejectedRate)).toBe(true);
  });
});

describe('percentile: nearest rank', () => {
  it.each([
    [[1], 0.95, 1],
    [[5, 1, 3], 0.5, 3],
    [Array.from({ length: 20 }, (_, i) => i + 1), 0.95, 19],
    [Array.from({ length: 20 }, (_, i) => i + 1), 1, 20],
  ])('%j at %d is %d', (values, p, expected) => {
    expect(percentile(values, p)).toBe(expected);
  });
});
