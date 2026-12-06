import type { ModelPort, Price } from '@afa/agent';
import { type SpanContext, type Tracer, traceModelCall } from '@afa/telemetry';

/**
 * The agent's model port, traced: each model call is a `chat <model id>` client span with the
 * tokens the provider reported and the cost at the price of `provider.ts` (chapter 15). A
 * decorator over `ModelPort`, so the loop, the registry and the evals do not change; what the
 * model was told and answered stays out, as no listed attribute can hold it.
 */
export function tracedModel(
  model: ModelPort,
  options: {
    readonly tracer: Tracer;
    readonly provider: string;
    readonly price: Price;
    readonly parent?: SpanContext | null;
  },
): ModelPort {
  const { tracer, provider, price, parent = null } = options;
  return {
    id: model.id,
    complete: (request) =>
      traceModelCall(
        tracer,
        {
          parent,
          provider,
          operation: 'chat',
          model: model.id,
          // `Price` is dollars per million tokens; the span counts millionths of a dollar.
          price: {
            inputPerMillion: Math.round(price.inputUsdPerMTok * 1_000_000),
            outputPerMillion: Math.round(price.outputUsdPerMTok * 1_000_000),
          },
        },
        async () => {
          const turn = await model.complete(request);
          return { value: turn, usage: turn.usage };
        },
      ),
  };
}
