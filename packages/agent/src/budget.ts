import type { Result } from './result';

/** What one model call used, as the provider reports it. */
export interface Usage {
  readonly inputTokens: number;
  readonly outputTokens: number;
}

/** A model's list price, in US dollars per million tokens. */
export interface Price {
  readonly inputUsdPerMTok: number;
  readonly outputUsdPerMTok: number;
}

/** Everything one run of the agent may spend. Each limit stops the run on its own. */
export interface Budget {
  /** Model calls. A step that only calls tools still costs a whole call. */
  readonly maxSteps: number;
  readonly maxInputTokens: number;
  readonly maxOutputTokens: number;
  /** The ceiling of one step's output, before the money and the tokens left lower it. */
  readonly maxOutputTokensPerStep: number;
  /** In millionths of a US dollar: 250_000 is $0.25. Integers, so no float sums drift. */
  readonly maxCostMicroUsd: number;
  /** Wall time of the whole run, by the caller's clock. */
  readonly timeoutMs: number;
}

export type BudgetLimit =
  | 'steps'
  | 'input-tokens'
  | 'output-tokens'
  | 'cost'
  | 'time'
  /** The provider reported no usable token count: an unmetered call is not a free one. */
  | 'usage-unknown';

export interface BudgetExceeded {
  readonly code: 'BUDGET_EXCEEDED';
  readonly limit: BudgetLimit;
}

export interface Spent {
  readonly steps: number;
  readonly inputTokens: number;
  readonly outputTokens: number;
  readonly costMicroUsd: number;
  readonly elapsedMs: number;
}

/** The price of a call, rounded up to a whole micro-dollar: a budget never rounds in its favour. */
export function costOf(usage: Usage, price: Price): number {
  // $X per million tokens is X micro-dollars per token.
  return Math.ceil(
    usage.inputTokens * price.inputUsdPerMTok + usage.outputTokens * price.outputUsdPerMTok,
  );
}

const isCount = (value: number) => Number.isSafeInteger(value) && value >= 0;

export interface Meter {
  /** Charges one step. The first limit it breaks is the answer; the run stops there. */
  charge(usage: Usage, elapsedMs: number): Result<void, BudgetExceeded>;
  /**
   * Whether another step may start, and its output cap: what the tokens and the money left can
   * still pay. A step that could not write a single token is not started.
   */
  nextStep(): Result<number, BudgetExceeded>;
  spent(): Spent;
}

/**
 * A budget for one run. It is checked after each step, with the usage the provider reports, and
 * the next step's output is capped by what is left, so the only overrun is one step's input.
 */
export function createMeter(budget: Budget, price: Price): Meter {
  for (const [key, value] of Object.entries(budget)) {
    if (!Number.isFinite(value) || value <= 0) {
      throw new RangeError(`createMeter: ${key} must be a positive number, got ${value}`);
    }
  }
  if (!(price.inputUsdPerMTok >= 0 && price.outputUsdPerMTok >= 0)) {
    throw new RangeError('createMeter: a price is a non-negative number of dollars per MTok');
  }
  let spent: Spent = { steps: 0, inputTokens: 0, outputTokens: 0, costMicroUsd: 0, elapsedMs: 0 };
  const exceeded = (limit: BudgetLimit) =>
    ({ ok: false, error: { code: 'BUDGET_EXCEEDED', limit } }) as const;

  return {
    charge(usage, elapsedMs) {
      if (!isCount(usage.inputTokens) || !isCount(usage.outputTokens)) {
        return exceeded('usage-unknown');
      }
      spent = {
        steps: spent.steps + 1,
        inputTokens: spent.inputTokens + usage.inputTokens,
        outputTokens: spent.outputTokens + usage.outputTokens,
        costMicroUsd: spent.costMicroUsd + costOf(usage, price),
        elapsedMs,
      };
      if (spent.steps > budget.maxSteps) return exceeded('steps');
      if (spent.elapsedMs > budget.timeoutMs) return exceeded('time');
      if (spent.inputTokens > budget.maxInputTokens) return exceeded('input-tokens');
      if (spent.outputTokens > budget.maxOutputTokens) return exceeded('output-tokens');
      if (spent.costMicroUsd > budget.maxCostMicroUsd) return exceeded('cost');
      return { ok: true, value: undefined };
    },
    nextStep() {
      if (spent.steps >= budget.maxSteps) return exceeded('steps');
      const tokens = Math.min(
        budget.maxOutputTokensPerStep,
        budget.maxOutputTokens - spent.outputTokens,
      );
      if (tokens < 1) return exceeded('output-tokens');
      const money = budget.maxCostMicroUsd - spent.costMicroUsd;
      const affordable =
        price.outputUsdPerMTok === 0 ? tokens : Math.floor(money / price.outputUsdPerMTok);
      if (affordable < 1) return exceeded('cost');
      return { ok: true, value: Math.min(tokens, affordable) };
    },
    spent: () => spent,
  };
}
