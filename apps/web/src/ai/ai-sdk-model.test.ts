import type { ModelRequest } from '@afa/agent';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, it } from 'vitest';
import { aiSdkModel } from './ai-sdk-model';

const usage = (input: number | undefined, output: number | undefined) => ({
  inputTokens: { total: input, noCache: input, cacheRead: 0, cacheWrite: 0 },
  outputTokens: { total: output, text: output, reasoning: 0 },
});

const request: ModelRequest = {
  system: 'Compose a page.',
  messages: [
    { role: 'user', text: 'A winter sale.' },
    {
      role: 'assistant',
      text: '',
      toolCalls: [{ id: 't1', name: 'catalog_search', input: { query: 'mug' } }],
    },
    {
      role: 'tool',
      results: [
        { callId: 't1', name: 'catalog_search', output: '{"products":[]}', isError: false },
      ],
    },
  ],
  tools: [
    {
      name: 'block_hero',
      description: 'A banner.',
      inputSchema: {
        type: 'object',
        properties: { title: { type: 'string' } },
        required: ['title'],
      },
    },
    { name: 'catalog_search', description: 'Finds products.', inputSchema: { type: 'object' } },
  ],
  maxOutputTokens: 1_000,
  timeoutMs: 30_000,
};

function mock(content: unknown[], finish: string, tokens = usage(1_200, 80)) {
  return new MockLanguageModelV4({
    modelId: 'mock-model',
    doGenerate: {
      content,
      finishReason: { unified: finish, raw: finish },
      usage: tokens,
      warnings: [],
    } as never,
  });
}

describe('aiSdkModel: the AI SDK behind the agent port', () => {
  it('sends the prompt, the history and the tools, and reads tool calls back without running them', async () => {
    const language = mock(
      [{ type: 'tool-call', toolCallId: 'c1', toolName: 'block_hero', input: '{"title":"Sale"}' }],
      'tool-calls',
    );
    const turn = await aiSdkModel(language, { timeoutMs: 5_000 }).complete(request);
    expect(turn).toEqual({
      text: '',
      toolCalls: [{ id: 'c1', name: 'block_hero', input: { title: 'Sale' } }],
      usage: { inputTokens: 1_200, outputTokens: 80 },
      finish: 'tool-calls',
    });
    const sent = language.doGenerateCalls[0];
    expect(sent?.maxOutputTokens).toBe(1_000);
    expect(sent?.tools?.map((tool) => tool.name)).toEqual(['block_hero', 'catalog_search']);
    expect(sent?.prompt.map((message) => message.role)).toEqual([
      'system',
      'user',
      'assistant',
      'tool',
    ]);
  });

  it('passes a call to a tool it was not offered through, for the loop to refuse', async () => {
    const language = mock(
      [{ type: 'tool-call', toolCallId: 'c1', toolName: 'admin_publish', input: '{"all":true}' }],
      'tool-calls',
    );
    const turn = await aiSdkModel(language, { timeoutMs: 5_000 }).complete(request);
    expect(turn.toolCalls.map((call) => call.name)).toEqual(['admin_publish']);
  });

  it('reports usage the provider left out as unknown, so the budget refuses it', async () => {
    const language = mock([{ type: 'text', text: 'Done.' }], 'stop', usage(undefined, 3));
    const turn = await aiSdkModel(language, { timeoutMs: 5_000 }).complete(request);
    expect(turn).toMatchObject({ text: 'Done.', finish: 'stop' });
    expect(Number.isNaN(turn.usage.inputTokens)).toBe(true);
  });

  it.each([
    ['length', 'length'],
    ['content-filter', 'other'],
    ['error', 'other'],
  ])('maps the finish reason %s to %s', async (unified, finish) => {
    const turn = await aiSdkModel(mock([], unified), { timeoutMs: 5_000 }).complete(request);
    expect(turn.finish).toBe(finish);
  });
});
