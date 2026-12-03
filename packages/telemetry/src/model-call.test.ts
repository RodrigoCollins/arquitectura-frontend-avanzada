import { describe, expect, it } from 'vitest';
import { traceModelCall } from './model-call';
import { manualClock, memoryExporter, sequentialIds } from './testing';
import { createTracer } from './tracer';

const setup = () => {
  const memory = memoryExporter();
  const clock = manualClock();
  const tracer = createTracer({
    exporter: memory.exporter,
    clock,
    ids: sequentialIds(),
    sampleRate: 1,
  });
  return { memory, clock, tracer };
};

const request = {
  provider: 'anthropic',
  operation: 'chat',
  model: 'model-small-2026-11',
  // $3 and $15 per million tokens, in millionths of a dollar.
  price: { inputPerMillion: 3_000_000, outputPerMillion: 15_000_000 },
};

describe('traceModelCall', () => {
  it('records a client span with the gen_ai attributes, the tokens and the cost', async () => {
    const { memory, clock, tracer } = setup();
    const value = await traceModelCall(tracer, request, async () => {
      clock.advance(850);
      return {
        value: { name: 'block_hero', input: { title: 'Hola, soy Ana: ana@example.com' } },
        usage: { inputTokens: 1_200, outputTokens: 300 },
        responseModel: 'model-small-2026-11-05',
      };
    });
    expect(value.name).toBe('block_hero');
    await tracer.flush();
    expect(memory.spans()).toMatchObject([
      {
        name: 'chat model-small-2026-11',
        kind: 'client',
        status: 'ok',
        endMs: 1_000_850,
        attributes: {
          'gen_ai.operation.name': 'chat',
          'gen_ai.provider.name': 'anthropic',
          'gen_ai.request.model': 'model-small-2026-11',
          'gen_ai.response.model': 'model-small-2026-11-05',
          'gen_ai.usage.input_tokens': 1_200,
          'gen_ai.usage.output_tokens': 300,
          // 1,200 x 3 + 300 x 15 = 8,100 millionths: $0.0081.
          'afa.gen_ai.cost_micros': 8_100,
        },
      },
    ]);
  });

  it('never records what the model was told or answered: no attribute can hold it', async () => {
    const { memory, tracer } = setup();
    await traceModelCall(tracer, request, async () => ({
      value: 'Hola, soy Ana: ana@example.com',
      usage: { inputTokens: 1, outputTokens: 1 },
    }));
    await tracer.flush();
    expect(JSON.stringify(memory.spans())).not.toContain('ana@example.com');
  });

  it('gives the call its span context, to carry to the provider or a tool server', async () => {
    const { tracer } = setup();
    const parent = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), sampled: true };
    const seen = await traceModelCall(tracer, { ...request, parent }, async (context) => ({
      value: context,
    }));
    expect(seen.traceId).toBe(parent.traceId);
    expect(seen.spanId).not.toBe(parent.spanId);
  });

  it('records no cost for a model without a price, and no tokens when the provider gave none', async () => {
    const { memory, tracer } = setup();
    const { price: _, ...unpriced } = request;
    await traceModelCall(tracer, unpriced, async () => ({ value: 1 }));
    await tracer.flush();
    expect(memory.spans()[0]?.attributes).toEqual({
      'gen_ai.operation.name': 'chat',
      'gen_ai.provider.name': 'anthropic',
      'gen_ai.request.model': 'model-small-2026-11',
    });
  });

  it('rethrows what the call throws, unchanged, with its class as error.type and never its message', async () => {
    const { memory, tracer } = setup();
    class RateLimitError extends Error {
      override name = 'RateLimitError';
    }
    const thrown = new RateLimitError('429 for key sk-live-1234');
    await expect(traceModelCall(tracer, request, async () => Promise.reject(thrown))).rejects.toBe(
      thrown,
    );
    await tracer.flush();
    expect(memory.spans()[0]).toMatchObject({
      status: 'error',
      attributes: { 'error.type': 'RateLimitError' },
    });
    expect(JSON.stringify(memory.spans())).not.toContain('sk-live');
  });

  it('accepts the model ids providers use, colons and slashes included', async () => {
    const { memory, tracer } = setup();
    await traceModelCall(
      tracer,
      { ...request, provider: 'aws.bedrock', model: 'vendor.model-v1:0' },
      async () => ({ value: 1 }),
    );
    await tracer.flush();
    expect(memory.spans()[0]).toMatchObject({
      name: 'chat vendor.model-v1:0',
      attributes: { 'gen_ai.request.model': 'vendor.model-v1:0' },
    });
  });
});
