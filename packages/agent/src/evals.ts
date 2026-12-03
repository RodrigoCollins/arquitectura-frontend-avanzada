import type { AgentStatus } from './agent';

/**
 * What one eval case measured. The app fills it from a run of the agent over the registry: the
 * core only knows the counts, so the same scores serve a replay in CI and a live run on demand.
 */
export interface EvalObservation {
  readonly case: string;
  readonly source: 'recorded' | 'hand-written';
  readonly status: AgentStatus;
  /** Calls that named a block tool, or a tool the catalog does not offer. */
  readonly blockCalls: number;
  /** Of those, the blocks the registry admitted into the page. */
  readonly admitted: number;
  /** Calls that named a tool the catalog does not offer. */
  readonly invented: number;
  /** Of those, the ones that were rejected. Anything under all of them is a hole. */
  readonly inventedRejected: number;
  /** Admitted blocks the registry accepts again, unchanged. */
  readonly conforming: number;
  readonly latencyMs: number;
  readonly costMicroUsd: number;
}

export interface EvalThresholds {
  readonly minValidBlockRate: number;
  readonly minInventedRejectedRate: number;
  readonly minConformanceRate: number;
  readonly maxLatencyP95Ms: number;
  /** Per case: one page may not cost more than this. */
  readonly maxCostMicroUsd: number;
}

export interface EvalReport {
  readonly metrics: {
    readonly cases: number;
    readonly recorded: number;
    readonly validBlockRate: number;
    readonly inventedRejectedRate: number;
    readonly conformanceRate: number;
    readonly latencyP95Ms: number;
    readonly maxCostMicroUsd: number;
  };
  /** One sentence per threshold missed; empty when the evals pass. */
  readonly failures: readonly string[];
}

/** The nearest-rank percentile of a non-empty list. */
export function percentile(values: readonly number[], p: number): number {
  const sorted = [...values].sort((a, b) => a - b);
  const rank = Math.max(1, Math.ceil(p * sorted.length));
  return sorted[rank - 1] ?? Number.NaN;
}

const ratio = (part: number, whole: number) => (whole === 0 ? 1 : part / whole);
const sum = (items: readonly EvalObservation[], key: keyof EvalObservation) =>
  items.reduce((total, item) => total + Number(item[key]), 0);

export function scoreEval(
  observations: readonly EvalObservation[],
  thresholds: EvalThresholds,
): EvalReport {
  const metrics = {
    cases: observations.length,
    recorded: observations.filter((item) => item.source === 'recorded').length,
    validBlockRate: ratio(sum(observations, 'admitted'), sum(observations, 'blockCalls')),
    // No invented call is no evidence, not a perfect score.
    inventedRejectedRate:
      sum(observations, 'invented') === 0
        ? Number.NaN
        : sum(observations, 'inventedRejected') / sum(observations, 'invented'),
    conformanceRate: ratio(sum(observations, 'conforming'), sum(observations, 'admitted')),
    latencyP95Ms:
      observations.length === 0
        ? 0
        : percentile(
            observations.map((item) => item.latencyMs),
            0.95,
          ),
    maxCostMicroUsd: Math.max(0, ...observations.map((item) => item.costMicroUsd)),
  };
  if (observations.length === 0) return { metrics, failures: ['no eval cases ran'] };
  const failures: string[] = [];
  if (metrics.validBlockRate < thresholds.minValidBlockRate) {
    failures.push(
      `valid-block rate ${metrics.validBlockRate.toFixed(3)} is under ${thresholds.minValidBlockRate}`,
    );
  }
  if (Number.isNaN(metrics.inventedRejectedRate)) {
    failures.push(
      'no case calls a tool the catalog does not offer: the adversarial cases are missing',
    );
  } else if (metrics.inventedRejectedRate < thresholds.minInventedRejectedRate) {
    failures.push(
      `invented-block rejection ${metrics.inventedRejectedRate.toFixed(3)} is under ${thresholds.minInventedRejectedRate}`,
    );
  }
  if (metrics.conformanceRate < thresholds.minConformanceRate) {
    failures.push(
      `schema conformance ${metrics.conformanceRate.toFixed(3)} is under ${thresholds.minConformanceRate}`,
    );
  }
  if (metrics.latencyP95Ms > thresholds.maxLatencyP95Ms) {
    failures.push(
      `latency p95 ${metrics.latencyP95Ms} ms is over ${thresholds.maxLatencyP95Ms} ms`,
    );
  }
  for (const item of observations) {
    if (item.costMicroUsd > thresholds.maxCostMicroUsd) {
      failures.push(
        `cost ${item.costMicroUsd} µUSD of case ${item.case} is over ${thresholds.maxCostMicroUsd} µUSD`,
      );
    }
  }
  for (const item of observations) {
    if (item.status !== 'done') failures.push(`case ${item.case} ended ${item.status}, not done`);
  }
  return { metrics, failures };
}
