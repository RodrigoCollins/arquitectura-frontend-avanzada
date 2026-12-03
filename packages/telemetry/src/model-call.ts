import type { Attributes } from './attributes';
import type { SpanContext } from './trace-context';
import type { Tracer } from './tracer';

/** What a provider charges, in millionths of the currency unit per million tokens. */
export type ModelPrice = {
  readonly inputPerMillion: number;
  readonly outputPerMillion: number;
};

export type ModelUsage = {
  readonly inputTokens: number;
  readonly outputTokens: number;
};

export type ModelRequest = {
  /** The span this call belongs to: the request or the agent step that made it. */
  readonly parent?: SpanContext | null;
  /** `gen_ai.provider.name`: `anthropic`, `openai`, `aws.bedrock`... */
  readonly provider: string;
  /** `gen_ai.operation.name`: `chat`, `generate_content`, `execute_tool`... */
  readonly operation: string;
  /** `gen_ai.request.model`: the id sent to the provider. */
  readonly model: string;
  /** Leave it out and the span has no cost: a price is never guessed. */
  readonly price?: ModelPrice;
};

export type ModelAnswer<T> = {
  readonly value: T;
  /** What the provider reported; `null` or absent when it reported nothing. */
  readonly usage?: ModelUsage | null;
  readonly responseModel?: string;
};

const CLASS_NAME = /^[A-Za-z_$][\w$]{0,63}$/;

/** The class of what was thrown, never its message: a provider's error may quote a key. */
function errorType(error: unknown): string {
  if (!(error instanceof Error)) return '_OTHER';
  try {
    return typeof error.name === 'string' && CLASS_NAME.test(error.name) ? error.name : 'Error';
  } catch {
    return 'Error';
  }
}

/**
 * Runs one model call inside a client span named `{operation} {model}`, with the attributes of
 * the OpenTelemetry GenAI conventions (in development), the tokens the provider reported and the
 * cost computed from `price`. The seam between the tracer and any model client: the call is a
 * function the caller writes (an SDK, a fetch, a recorded fixture), and it receives the span's
 * context to pass on. What the model was told and what it answered are never recorded: no listed
 * attribute can hold them. It returns or throws exactly what the call does.
 */
export async function traceModelCall<T>(
  tracer: Tracer,
  request: ModelRequest,
  call: (context: SpanContext) => Promise<ModelAnswer<T>>,
): Promise<T> {
  const span = tracer.startSpan(`${request.operation} ${request.model}`, {
    parent: request.parent ?? null,
    kind: 'client',
    attributes: {
      'gen_ai.operation.name': request.operation,
      'gen_ai.provider.name': request.provider,
      'gen_ai.request.model': request.model,
    },
  });
  let answer: ModelAnswer<T>;
  try {
    answer = await call(span.context);
  } catch (error) {
    span.setAttributes({ 'error.type': errorType(error) });
    span.end('error');
    throw error;
  }
  const { usage, responseModel } = answer;
  const cost =
    usage === undefined || usage === null || request.price === undefined
      ? null
      : Math.ceil(
          (usage.inputTokens * request.price.inputPerMillion +
            usage.outputTokens * request.price.outputPerMillion) /
            1_000_000,
        );
  const attributes: Attributes = {
    ...(usage === undefined || usage === null
      ? {}
      : {
          'gen_ai.usage.input_tokens': usage.inputTokens,
          'gen_ai.usage.output_tokens': usage.outputTokens,
        }),
    ...(cost === null ? {} : { 'afa.gen_ai.cost_micros': cost }),
    ...(responseModel === undefined ? {} : { 'gen_ai.response.model': responseModel }),
  };
  span.setAttributes(attributes);
  span.end('ok');
  return answer.value;
}
