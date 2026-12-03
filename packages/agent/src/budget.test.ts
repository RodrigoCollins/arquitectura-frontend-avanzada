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

  it('stops on time, measured by the caller’s clock, and on a clock that is not a number', () => {
    expect(createMeter(budget, price).charge({ inputTokens: 1, outputTokens: 1 }, 30_001)).toEqual({
      ok: false,
      error: { code: 'BUDGET_EXCEEDED', limit: 'time' },
    });
    expect(
      createMeter(budget, price).charge({ inputTokens: 1, outputTokens: 1 }, Number.NaN),
    ).toEqual({
      ok: false,
      error: { code: 'BUDGET_EXCEEDED', limit: 'time' },
    });
  });

  it('offers a step only the output and the input the budget can still pay, and the time left', () => {
    const meter = createMeter(budget, price);
    expect(meter.nextStep(0)).toEqual({
      ok: true,
      value: { maxOutputTokens: 1_000, timeLeftMs: 30_000 },
    });
    meter.charge({ inputTokens: 2_000, outputTokens: 0 }, 1_000);
    meter.charge({ inputTokens: 2_000, outputTokens: 900 }, 1_000);
    // $0.034 spent of $0.06. The next input, estimated by the last one (2,000 tokens, $0.008),
    // is reserved first: $0.018 is left for output, 900 tokens at $20/MTok.
    expect(meter.nextStep(1_000)).toEqual({
      ok: true,
      value: { maxOutputTokens: 900, timeLeftMs: 29_000 },
    });
  });

  it.each([
    ['the steps are spent', { inputTokens: 1, outputTokens: 1 }, 3, 0, 'steps'],
    ['the time is up', { inputTokens: 1, outputTokens: 1 }, 1, 30_000, 'time'],
    ['the clock is not a number', { inputTokens: 1, outputTokens: 1 }, 1, Number.NaN, 'time'],
    ['the next input would not fit', { inputTokens: 6_000, outputTokens: 1 }, 1, 0, 'input-tokens'],
    ['no output token is left', { inputTokens: 1, outputTokens: 2_000 }, 1, 0, 'output-tokens'],
    [
      'the money left after the next input buys no output',
      { inputTokens: 5_000, outputTokens: 1_000 },
      1,
      0,
      'cost',
    ],
  ] as const)('starts no step when %s', (_, usage, times, elapsedMs, limit) => {
    const meter = createMeter({ ...budget, maxOutputTokens: 2_000 }, price);
    for (let step = 0; step < times; step += 1) meter.charge(usage, 0);
    expect(meter.nextStep(elapsedMs)).toEqual({
      ok: false,
      error: { code: 'BUDGET_EXCEEDED', limit },
    });
  });

  it('refuses usage a provider reports as missing or negative, and counts that step at its cap', () => {
    const meter = createMeter(budget, price);
    meter.nextStep(0);
    expect(meter.charge({ inputTokens: Number.NaN, outputTokens: 1 }, 0)).toEqual({
      ok: false,
      error: { code: 'BUDGET_EXCEEDED', limit: 'usage-unknown' },
    });
    // Not free: the step is counted with the whole output it was offered.
    expect(meter.spent()).toMatchObject({ steps: 1, outputTokens: 1_000, costMicroUsd: 20_000 });
    expect(meter.charge({ inputTokens: -5, outputTokens: 1 }, 0)).toMatchObject({ ok: false });
  });

  it('refuses a budget that cannot be met, when it is defined', () => {
    expect(() => createMeter({ ...budget, maxSteps: 0 }, price)).toThrow(/maxSteps/);
    expect(() => createMeter(budget, { ...price, outputUsdPerMTok: -1 })).toThrow(/price/);
  });
});
