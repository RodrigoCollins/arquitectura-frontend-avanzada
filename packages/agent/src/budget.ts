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

export interface NextStep {
  /** The output cap of the step: what the output tokens and the money left can still pay. */
  readonly maxOutputTokens: number;
  /** The wall time left for the run: the model port's deadline for this step. */
  readonly timeLeftMs: number;
}

export interface Meter {
  /**
   * Whether another step may start, and with what. The next step's input is not known before it
   * is sent, so it is estimated by the last one (the history only grows) and reserved first: a
   * step starts only if that input fits and the money left after it buys at least one token.
   */
  nextStep(elapsedMs: number): Result<NextStep, BudgetExceeded>;
  /** Charges one step. The first limit it breaks is the answer; the run stops there. */
  charge(usage: Usage, elapsedMs: number): Result<void, BudgetExceeded>;
  spent(): Spent;
}

/**
 * A budget for one run, kept in the code around the model, never in the prompt. Every check is
 * written `!(spent <= max)`, so a NaN from a provider or a clock refuses instead of passing.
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
  let lastInputTokens = 0;
  let granted = 0;
  const exceeded = (limit: BudgetLimit) =>
    ({ ok: false, error: { code: 'BUDGET_EXCEEDED', limit } }) as const;
  const add = (usage: Usage, elapsedMs: number) => {
    spent = {
      steps: spent.steps + 1,
      inputTokens: spent.inputTokens + usage.inputTokens,
      outputTokens: spent.outputTokens + usage.outputTokens,
      costMicroUsd: spent.costMicroUsd + costOf(usage, price),
      elapsedMs,
    };
  };

  return {
    nextStep(elapsedMs) {
      if (!(spent.steps < budget.maxSteps)) return exceeded('steps');
      if (!(elapsedMs < budget.timeoutMs)) return exceeded('time');
      if (!(spent.inputTokens + lastInputTokens <= budget.maxInputTokens)) {
        return exceeded('input-tokens');
      }
      const tokens = Math.min(
        budget.maxOutputTokensPerStep,
        budget.maxOutputTokens - spent.outputTokens,
      );
      if (!(tokens >= 1)) return exceeded('output-tokens');
      const money =
        budget.maxCostMicroUsd -
        spent.costMicroUsd -
        costOf({ inputTokens: lastInputTokens, outputTokens: 0 }, price);
      const affordable =
        price.outputUsdPerMTok === 0 ? tokens : Math.floor(money / price.outputUsdPerMTok);
      if (!(affordable >= 1)) return exceeded('cost');
      granted = Math.min(tokens, affordable);
      return {
        ok: true,
        value: { maxOutputTokens: granted, timeLeftMs: budget.timeoutMs - elapsedMs },
      };
    },
    charge(usage, elapsedMs) {
      if (!isCount(usage.inputTokens) || !isCount(usage.outputTokens)) {
        // Paid but not reported: counted at the last input and the whole output it was offered.
        add({ inputTokens: lastInputTokens, outputTokens: granted }, elapsedMs);
        return exceeded('usage-unknown');
      }
      add(usage, elapsedMs);
      lastInputTokens = usage.inputTokens;
      if (!(spent.steps <= budget.maxSteps)) return exceeded('steps');
      if (!(spent.elapsedMs <= budget.timeoutMs)) return exceeded('time');
      if (!(spent.inputTokens <= budget.maxInputTokens)) return exceeded('input-tokens');
      if (!(spent.outputTokens <= budget.maxOutputTokens)) return exceeded('output-tokens');
      if (!(spent.costMicroUsd <= budget.maxCostMicroUsd)) return exceeded('cost');
      return { ok: true, value: undefined };
    },
    spent: () => spent,
  };
}
