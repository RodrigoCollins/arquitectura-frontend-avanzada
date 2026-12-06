import type { Budget, ModelPort, Price } from '@afa/agent';
import { createAnthropic } from '@ai-sdk/anthropic';
import { serverTracer } from '../telemetry/server-telemetry';
import { aiSdkModel } from './ai-sdk-model';
import { tracedModel } from './traced-model';

/**
 * The one module that names a provider. Model ids, prices, timeouts and budgets live here; the
 * agent loop, the registry and the evals only see `ModelPort`. Changing provider is this file
 * and its test: the AI SDK has a package per provider with the same `LanguageModel` shape.
 */
export const MODELS = {
  /** Composes a page from the registry's blocks. Prices: platform.claude.com, December 2026. */
  compose: {
    provider: 'anthropic',
    id: 'claude-opus-5-5',
    price: { inputUsdPerMTok: 4, outputUsdPerMTok: 20 } satisfies Price,
    stepTimeoutMs: 60_000,
  },
} as const;

export type ModelRole = keyof typeof MODELS;

/**
 * What one run may spend. A page is a few short blocks: four steps (search, compose, one repair,
 * the closing sentence) and, at the prices above, $0.40. A step starts only if its input,
 * estimated by the last one, and one output token still fit, so the overrun is at most what one
 * step's input grows over the previous one.
 */
export const BUDGETS = {
  composePage: {
    maxSteps: 4,
    maxInputTokens: 40_000,
    maxOutputTokens: 12_000,
    maxOutputTokensPerStep: 6_000,
    maxCostMicroUsd: 400_000,
    timeoutMs: 120_000,
  },
} as const satisfies Readonly<Record<string, Budget>>;

/**
 * The live model of a role, traced. The key is read on the server, from the environment it is
 * given.
 */
export function liveModel(
  role: ModelRole,
  env: Readonly<Record<string, string | undefined>>,
): ModelPort {
  const apiKey = env['ANTHROPIC_API_KEY'];
  if (apiKey === undefined || apiKey === '') {
    throw new Error('ANTHROPIC_API_KEY is not set: the live evals need a provider key');
  }
  const model = MODELS[role];
  const live = aiSdkModel(createAnthropic({ apiKey })(model.id), {
    timeoutMs: model.stepTimeoutMs,
  });
  // Every live call is a span of the server's trace, with its tokens and cost (chapter 15).
  return tracedModel(live, { tracer: serverTracer, provider: model.provider, price: model.price });
}
