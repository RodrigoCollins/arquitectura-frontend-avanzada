import { type ModelPort, type ModelTurn, manualClock } from '@afa/agent';
import { exampleRegistry } from '@afa/registry/blocks';
import { createTracer } from '@afa/telemetry';
import {
  memoryExporter,
  sequentialIds,
  manualClock as telemetryClock,
} from '@afa/telemetry/testing';
import { describe, expect, it } from 'vitest';
import { composePageWithAgent } from './compose-page';
import { PROMPTS } from './prompts';
import { BUDGETS, MODELS } from './provider';
import { tracedModel } from './traced-model';

const turns: readonly ModelTurn[] = [
  {
    text: '',
    toolCalls: [{ id: 'c1', name: 'catalog_search', input: { query: 'mug' } }],
    usage: { inputTokens: 2_000, outputTokens: 300 },
    finish: 'tool-calls',
  },
  {
    text: 'A winter page for Ana, ana@example.com.',
    toolCalls: [],
    usage: { inputTokens: 2_500, outputTokens: 100 },
    finish: 'stop',
  },
];

function scripted(): { readonly model: ModelPort; readonly clock: { now(): number } } {
  const clock = manualClock();
  let step = 0;
  return {
    clock,
    model: {
      id: 'model-small-2026-11',
      async complete() {
        clock.advance(1_000);
        const next = turns[step];
        step += 1;
        if (next === undefined) throw new Error('the script has no more turns');
        return next;
      },
    },
  };
}

const compose = (model: ModelPort, clock: { now(): number }) =>
  composePageWithAgent({
    registry: exampleRegistry,
    model,
    prompt: PROMPTS.composePage,
    request: 'A winter sale page for mugs, for Ana at ana@example.com.',
    products: [{ id: 'MUG-2', name: 'Enamel mug', priceCents: 1450, currency: 'EUR' }],
    budget: BUDGETS.composePage,
    price: MODELS.compose.price,
    now: clock.now,
  });

describe('tracedModel: the agent model port, one span per model call', () => {
  it('traces each step of a run with its tokens and cost, and changes nothing of the run', async () => {
    const memory = memoryExporter();
    const tracer = createTracer({
      exporter: memory.exporter,
      clock: telemetryClock(),
      ids: sequentialIds(),
      sampleRate: 1,
    });
    const plain = scripted();
    const traced = scripted();
    const expected = await compose(plain.model, plain.clock);
    const model = tracedModel(traced.model, {
      tracer,
      provider: 'anthropic',
      price: MODELS.compose.price,
    });
    expect(model.id).toBe('model-small-2026-11');
    expect(await compose(model, traced.clock)).toEqual(expected);
    await tracer.flush();
    expect(
      memory.spans().map(({ name, kind, attributes }) => ({ name, kind, attributes })),
    ).toEqual([
      {
        name: 'chat model-small-2026-11',
        kind: 'client',
        attributes: {
          'gen_ai.operation.name': 'chat',
          'gen_ai.provider.name': 'anthropic',
          'gen_ai.request.model': 'model-small-2026-11',
          'gen_ai.usage.input_tokens': 2_000,
          'gen_ai.usage.output_tokens': 300,
          // 2,000 x $4 + 300 x $20 per million tokens: 14,000 millionths of a dollar.
          'afa.gen_ai.cost_micros': 14_000,
        },
      },
      {
        name: 'chat model-small-2026-11',
        kind: 'client',
        attributes: {
          'gen_ai.operation.name': 'chat',
          'gen_ai.provider.name': 'anthropic',
          'gen_ai.request.model': 'model-small-2026-11',
          'gen_ai.usage.input_tokens': 2_500,
          'gen_ai.usage.output_tokens': 100,
          'afa.gen_ai.cost_micros': 12_000,
        },
      },
    ]);
  });

  it('records neither the request, nor the catalog, nor what the model answered', async () => {
    const memory = memoryExporter();
    const tracer = createTracer({
      exporter: memory.exporter,
      clock: telemetryClock(),
      ids: sequentialIds(),
      sampleRate: 1,
    });
    const { model, clock } = scripted();
    await compose(
      tracedModel(model, { tracer, provider: 'anthropic', price: MODELS.compose.price }),
      clock,
    );
    await tracer.flush();
    const text = JSON.stringify(memory.spans());
    for (const secret of ['ana@example.com', 'winter', 'Enamel mug', 'catalog_search']) {
      expect(text).not.toContain(secret);
    }
  });
});
