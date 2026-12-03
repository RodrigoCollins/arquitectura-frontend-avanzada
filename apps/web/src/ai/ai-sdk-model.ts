import type { FinishReason, Message, ModelPort } from '@afa/agent';
import { generateText, jsonSchema, type LanguageModel, type ModelMessage, tool } from 'ai';

/** The agent's history in the AI SDK's message shapes. */
function messagesOf(messages: readonly Message[]): ModelMessage[] {
  return messages.map((message): ModelMessage => {
    if (message.role === 'user') return { role: 'user', content: message.text };
    if (message.role === 'assistant') {
      return {
        role: 'assistant',
        content: [
          ...(message.text === '' ? [] : [{ type: 'text' as const, text: message.text }]),
          ...message.toolCalls.map((call) => ({
            type: 'tool-call' as const,
            toolCallId: call.id,
            toolName: call.name,
            input: call.input,
          })),
        ],
      };
    }
    return {
      role: 'tool',
      content: message.results.map((result) => ({
        type: 'tool-result' as const,
        toolCallId: result.callId,
        toolName: result.name,
        output: result.isError
          ? { type: 'error-text' as const, value: result.output }
          : { type: 'text' as const, value: result.output },
      })),
    };
  });
}

const FINISH: Readonly<Record<string, FinishReason>> = {
  stop: 'stop',
  'tool-calls': 'tool-calls',
  length: 'length',
};

/**
 * Any AI SDK language model as the agent's `ModelPort`: one `generateText` call per step. The
 * tools have no `execute`, so the SDK runs nothing: it returns the calls, and the loop decides.
 * Usage the provider leaves out is `NaN`, which the budget refuses instead of counting as free.
 */
export function aiSdkModel(
  model: LanguageModel,
  options: { readonly timeoutMs: number },
): ModelPort {
  return {
    id: typeof model === 'string' ? model : model.modelId,
    async complete(request) {
      const result = await generateText({
        model,
        system: request.system,
        messages: messagesOf(request.messages),
        tools: Object.fromEntries(
          request.tools.map((spec) => [
            spec.name,
            tool({ description: spec.description, inputSchema: jsonSchema(spec.inputSchema) }),
          ]),
        ),
        maxOutputTokens: request.maxOutputTokens,
        maxRetries: 0,
        abortSignal: AbortSignal.timeout(
          Math.max(1, Math.min(options.timeoutMs, request.timeoutMs)),
        ),
      });
      return {
        text: result.text,
        toolCalls: result.toolCalls.map((call) => ({
          id: call.toolCallId,
          name: call.toolName,
          input: call.input,
        })),
        usage: {
          inputTokens: result.usage.inputTokens ?? Number.NaN,
          outputTokens: result.usage.outputTokens ?? Number.NaN,
        },
        finish: FINISH[result.finishReason] ?? 'other',
      };
    },
  };
}
