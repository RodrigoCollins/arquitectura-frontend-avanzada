import { createMeter } from '@afa/agent';
import { describe, expect, it } from 'vitest';
import { BUDGETS, liveModel, MODELS } from './provider';

describe('the provider module: every model, price and budget the app uses, in one file', () => {
  it('prices each model in dollars per million tokens, as the provider lists them', () => {
    expect(MODELS.compose).toEqual({
      provider: 'anthropic',
      id: 'claude-opus-5-5',
      price: { inputUsdPerMTok: 4, outputUsdPerMTok: 20 },
      stepTimeoutMs: 60_000,
    });
  });

  it('gives every budget room for at least one full step', () => {
    const meter = createMeter(BUDGETS.composePage, MODELS.compose.price);
    expect(meter.nextStep(0)).toMatchObject({
      ok: true,
      value: { maxOutputTokens: BUDGETS.composePage.maxOutputTokensPerStep },
    });
  });

  it('asks for the key by name when it is missing', () => {
    expect(() => liveModel('compose', {})).toThrow('ANTHROPIC_API_KEY is not set');
  });
});
