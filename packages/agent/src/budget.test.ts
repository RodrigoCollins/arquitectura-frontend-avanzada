import { describe, expect, it } from 'vitest';
import { type Budget, costOf, createMeter, type Price } from './budget';

const price: Price = { inputUsdPerMTok: 4, outputUsdPerMTok: 20 };
const budget: Budget = {
  maxSteps: 3,
  maxInputTokens: 10_000,
  maxOutputTokens: 2_000,
  maxCostMicroUsd: 60_000,
  timeoutMs: 30_000,
  maxOutputTokensPerStep: 1_000,
};

describe('costOf: tokens to money, in whole micro-dollars', () => {
  it('prices input and output apart, and rounds up', () => {
    // 1,000 input tokens at $4/MTok = $0.004; 500 output at $20/MTok = $0.01.
    expect(costOf({ inputTokens: 1_000, outputTokens: 500 }, price)).toBe(14_000);
    expect(costOf({ inputTokens: 1, outputTokens: 0 }, { ...price, inputUsdPerMTok: 0.25 })).toBe(
      1,
    );
  });
});

describe('createMeter: a budget the loop cannot talk its way past', () => {
  it('lets a step through while every limit holds, and says what was spent', () => {
    const meter = createMeter(budget, price);
    expect(meter.charge({ inputTokens: 1_000, outputTokens: 500 }, 1_200)).toEqual({
      ok: true,
      value: undefined,
    });
    expect(meter.spent()).toEqual({
      steps: 1,
      inputTokens: 1_000,
      outputTokens: 500,
      costMicroUsd: 14_000,
      elapsedMs: 1_200,
    });
  });

  it.each([
    ['steps', [100, 100, 100, 100], 10, 'steps'],
    ['input tokens', [6_000, 6_000], 10, 'input-tokens'],
    ['output tokens', [100, 100, 100], 900, 'output-tokens'],
    ['cost', [9_000, 900], 1_100, 'cost'],
  ] as const)('stops on %s, naming the limit', (_, inputs, outputTokens, limit) => {
    const meter = createMeter(
      { ...budget, maxOutputTokens: limit === 'cost' ? 5_000 : 2_000 },
      price,
    );
    const results = inputs.map((inputTokens) => meter.charge({ inputTokens, outputTokens }, 0));
    expect(results.slice(0, -1).every((result) => result.ok)).toBe(true);
    expect(results.at(-1)).toEqual({ ok: false, error: { code: 'BUDGET_EXCEEDED', limit } });
  });

  it('stops on time, measured by the caller’s clock', () => {
    const meter = createMeter(budget, price);
    expect(meter.charge({ inputTokens: 1, outputTokens: 1 }, 30_001)).toEqual({
      ok: false,
      error: { code: 'BUDGET_EXCEEDED', limit: 'time' },
    });
  });

  it('never offers a step more output than the money and the tokens left can pay', () => {
    const meter = createMeter(budget, price);
    expect(meter.nextStep()).toEqual({ ok: true, value: 1_000 });
    // $0.06 budget; 9,000 input tokens cost $0.036, leaving $0.024: 1,200 output tokens at $20/MTok.
    meter.charge({ inputTokens: 9_000, outputTokens: 0 }, 0);
    expect(meter.nextStep()).toEqual({ ok: true, value: 1_000 });
    meter.charge({ inputTokens: 0, outputTokens: 900 }, 0);
    // $0.006 left: 300 tokens; output tokens left: 1,100.
    expect(meter.nextStep()).toEqual({ ok: true, value: 300 });
  });

  it.each([
    ['the steps are spent', { inputTokens: 1, outputTokens: 1 }, 3, 'steps'],
    ['no output token is left', { inputTokens: 1, outputTokens: 2_000 }, 1, 'output-tokens'],
    [
      'the money left buys no output token',
      { inputTokens: 10_000, outputTokens: 1_000 },
      1,
      'cost',
    ],
  ] as const)('starts no step when %s', (_, usage, times, limit) => {
    const meter = createMeter({ ...budget, maxOutputTokens: 2_000 }, price);
    for (let step = 0; step < times; step += 1) meter.charge(usage, 0);
    expect(meter.nextStep()).toEqual({ ok: false, error: { code: 'BUDGET_EXCEEDED', limit } });
  });

  it('counts tokens a provider reports as missing or negative as a refusal, not as free', () => {
    const meter = createMeter(budget, price);
    expect(meter.charge({ inputTokens: Number.NaN, outputTokens: 1 }, 0)).toEqual({
      ok: false,
      error: { code: 'BUDGET_EXCEEDED', limit: 'usage-unknown' },
    });
    expect(meter.charge({ inputTokens: -5, outputTokens: 1 }, 0)).toMatchObject({ ok: false });
  });

  it('refuses a budget that cannot be met, when it is defined', () => {
    expect(() => createMeter({ ...budget, maxSteps: 0 }, price)).toThrow(/maxSteps/);
    expect(() => createMeter(budget, { ...price, outputUsdPerMTok: -1 })).toThrow(/price/);
  });
});
