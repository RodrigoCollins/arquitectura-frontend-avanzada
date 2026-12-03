import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  catalogFingerprint,
  type EvalObservation,
  type EvalThresholds,
  type ModelPort,
  type Recording,
} from '@afa/agent';
import type { AnyBlockDefinition, Registry } from '@afa/registry';
import type { Product } from '@afa/registry/blocks/product-grid';
import { type Composed, composePageWithAgent, composeTools, observe } from '../compose-page';
import { PROMPTS } from '../prompts';
import { BUDGETS, MODELS } from '../provider';

/** A recording, and for a hand-written one what the page must hold after the registry. */
export interface EvalCase extends Recording {
  readonly expected?: {
    readonly blocks: readonly string[];
    readonly rejections: readonly string[];
  };
}

/**
 * The bar the generative UI holds. Two are absolute: no invented block reaches a page and every
 * admitted block is valid again. The valid-block rate counts the adversarial cases on purpose: it
 * is what the model proposed that the registry let through, not how good the model is.
 */
export const EVAL_THRESHOLDS: EvalThresholds = {
  minValidBlockRate: 0.7,
  minInventedRejectedRate: 1,
  minConformanceRate: 1,
  maxLatencyP95Ms: 20_000,
  maxCostMicroUsd: 150_000,
};

export const CASES_DIR = join(import.meta.dirname, 'cases');

export function loadCases(dir = CASES_DIR): readonly EvalCase[] {
  return readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .sort()
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as EvalCase);
}

/** The fingerprints a case must carry to be replayed against this catalog and this prompt. */
export function currentFingerprints(registry: Registry<AnyBlockDefinition>) {
  return {
    prompt: PROMPTS.composePage.key,
    promptFingerprint: PROMPTS.composePage.fingerprint,
    catalogFingerprint: catalogFingerprint(composeTools(registry).tools),
  };
}

export async function runEvalCase<D extends AnyBlockDefinition>(
  evalCase: EvalCase,
  registry: Registry<D>,
  products: readonly Product[],
  model: ModelPort,
  now: () => number,
): Promise<{ readonly composed: Composed<D>; readonly observation: EvalObservation }> {
  const composed = await composePageWithAgent({
    registry,
    model,
    prompt: PROMPTS.composePage,
    request: evalCase.request,
    products,
    budget: BUDGETS.composePage,
    price: MODELS.compose.price,
    now,
  });
  return {
    composed,
    observation: await observe(evalCase.case, evalCase.source, composed, registry),
  };
}
