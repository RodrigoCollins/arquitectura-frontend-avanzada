import { describe, expect, it } from 'vitest';
import type { ModelPort, ModelRequest } from './model';
import {
  catalogFingerprint,
  manualClock,
  type Recording,
  recordingModel,
  replayModel,
  requestFingerprint,
} from './replay';

const request: ModelRequest = {
  system: 'Compose.',
  messages: [],
  tools: [],
  maxOutputTokens: 100,
  timeoutMs: 1_000,
};
const recording: Recording = {
  case: 'winter-sale',
  source: 'hand-written',
  model: 'claude-opus-5-5',
  prompt: 'compose-page@1',
  promptFingerprint: '00000000',
  catalogFingerprint: '00000000',
  request: 'A winter sale page.',
  turns: [
    {
      text: '',
      toolCalls: [{ id: 't1', name: 'block_hero', input: { title: 'Sale' } }],
      usage: { inputTokens: 900, outputTokens: 120 },
      finish: 'tool-calls',
      latencyMs: 1_800,
      request: requestFingerprint(request),
    },
  ],
};

describe('replayModel: a recorded run, played back with its latency and usage', () => {
  it('answers each step with the recorded turn and moves the clock by its latency', async () => {
    const clock = manualClock();
    const model = replayModel(recording, clock);
    expect(model.id).toBe('claude-opus-5-5');
    await expect(model.complete(request)).resolves.toEqual({
      text: '',
      toolCalls: [{ id: 't1', name: 'block_hero', input: { title: 'Sale' } }],
      usage: { inputTokens: 900, outputTokens: 120 },
      finish: 'tool-calls',
    });
    expect(clock.now()).toBe(1_800);
  });

  it('fails when the loop sends the model something else than it was recorded with', async () => {
    const model = replayModel(recording, manualClock());
    const changed: ModelRequest = {
      ...request,
      messages: [{ role: 'user', text: 'Another page.' }],
    };
    await expect(model.complete(changed)).rejects.toThrow(
      `winter-sale: turn 1 was recorded for request ${requestFingerprint(request)}, and the loop sent ${requestFingerprint(changed)}; record it again`,
    );
  });

  it('fingerprints what the model reads, not the deadline of the step', () => {
    expect(requestFingerprint({ ...request, timeoutMs: 5 })).toBe(requestFingerprint(request));
    expect(requestFingerprint({ ...request, system: 'Other.' })).not.toBe(
      requestFingerprint(request),
    );
  });

  it('fails loudly past the end of the recording: a changed loop needs a new recording', async () => {
    const model = replayModel(recording, manualClock());
    await model.complete(request);
    await expect(model.complete(request)).rejects.toThrow(
      'winter-sale: the recording ends after 1 turn; record it again',
    );
  });
});

describe('recordingModel: a live model, recorded turn by turn', () => {
  it('keeps each turn with the latency the clock measured', async () => {
    const clock = manualClock();
    const live: ModelPort = {
      id: 'live-model',
      async complete() {
        clock.advance(2_400);
        return {
          text: 'Done.',
          toolCalls: [],
          usage: { inputTokens: 10, outputTokens: 2 },
          finish: 'stop',
        };
      },
    };
    const recorder = recordingModel(live, clock);
    await recorder.complete(request);
    expect(recorder.turns).toEqual([
      {
        request: requestFingerprint(request),
        text: 'Done.',
        toolCalls: [],
        usage: { inputTokens: 10, outputTokens: 2 },
        finish: 'stop',
        latencyMs: 2_400,
      },
    ]);
  });
});

describe('catalogFingerprint: the tools a recording was made against', () => {
  it('changes with any tool, and not with the order of keys', () => {
    const tool = {
      name: 'block_hero',
      description: 'A banner.',
      inputSchema: { type: 'object', required: ['title'] },
    };
    const reordered = {
      inputSchema: { required: ['title'], type: 'object' },
      description: 'A banner.',
      name: 'block_hero',
    };
    expect(catalogFingerprint([tool])).toBe(catalogFingerprint([reordered]));
    expect(catalogFingerprint([tool])).not.toBe(
      catalogFingerprint([{ ...tool, description: 'A banner!' }]),
    );
  });
});
