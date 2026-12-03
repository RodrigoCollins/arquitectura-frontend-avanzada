import { anyone, defineServerFunction, fail, ok } from '@afa/server-functions';
import { createTracer, formatTraceparent } from '@afa/telemetry';
import { manualClock, memoryExporter, sequentialIds } from '@afa/telemetry/testing';
import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { tracedCall } from './traced-call';

const echo = defineServerFunction({
  name: 'echo',
  input: z.object({ n: z.number().int() }),
  policy: anyone(),
  handler: async ({ n }) =>
    n < 0
      ? fail({ code: 'NEGATIVE' })
      : n === 13
        ? Promise.reject(new Error('db: password=hunter2'))
        : ok({ n }),
});

const setup = () => {
  const memory = memoryExporter();
  const tracer = createTracer({
    exporter: memory.exporter,
    clock: manualClock(),
    ids: sequentialIds(),
    sampleRate: 1,
  });
  const report = vi.fn();
  const runtime = { session: { current: async () => null }, report, errorId: () => 'err-7' };
  return { memory, tracer, report, runtime };
};

const parent = { traceId: 'a'.repeat(32), spanId: 'b'.repeat(16), sampled: true };

describe('tracedCall', () => {
  it('runs the server function inside a server span that continues the caller trace', async () => {
    const { memory, tracer, runtime } = setup();
    const answer = await tracedCall(echo, { n: 2 }, runtime, tracer, formatTraceparent(parent));
    expect(answer).toEqual({ ok: true, value: { n: 2 } });
    await tracer.flush();
    expect(memory.spans()).toMatchObject([
      {
        name: 'server_function echo',
        kind: 'server',
        traceId: parent.traceId,
        parentSpanId: parent.spanId,
        status: 'ok',
        attributes: { 'afa.fn': 'echo', 'afa.policy': 'public', 'afa.outcome': 'ok' },
      },
    ]);
  });

  it('records a caller trace only when the server rate agrees: a sampled flag is a claim', async () => {
    const memory = memoryExporter();
    const tracer = createTracer({
      exporter: memory.exporter,
      clock: manualClock(),
      ids: sequentialIds(),
      sampleRate: 0.1,
    });
    const { runtime } = setup();
    const forced = { traceId: `${'a'.repeat(24)}ffffffff`, spanId: 'b'.repeat(16), sampled: true };
    const honest = { traceId: `${'a'.repeat(24)}00000001`, spanId: 'b'.repeat(16), sampled: true };
    await tracedCall(echo, { n: 1 }, runtime, tracer, formatTraceparent(forced));
    await tracedCall(echo, { n: 1 }, runtime, tracer, formatTraceparent(honest));
    await tracer.flush();
    expect(memory.spans().map(({ traceId }) => traceId)).toEqual([honest.traceId]);
  });

  it('starts a new trace for a traceparent it cannot read: the header is the caller input', async () => {
    const { memory, tracer, runtime } = setup();
    await tracedCall(
      echo,
      { n: 2 },
      runtime,
      tracer,
      `00-${parent.traceId}-${parent.spanId}-01\r\nX-Evil: 1`,
    );
    await tracer.flush();
    expect(memory.spans()[0]).toMatchObject({ parentSpanId: null });
    expect(memory.spans()[0]?.traceId).not.toBe(parent.traceId);
  });

  it('names a domain error or a refusal as the outcome, without marking the span as failed', async () => {
    const { memory, tracer, runtime } = setup();
    await tracedCall(echo, { n: -1 }, runtime, tracer, undefined);
    await tracedCall(echo, { n: 'two' }, runtime, tracer, undefined);
    await tracer.flush();
    expect(
      memory.spans().map(({ status, attributes }) => [status, attributes['afa.outcome']]),
    ).toEqual([
      ['unset', 'NEGATIVE'],
      ['unset', 'INVALID_INPUT'],
    ]);
  });

  it('marks INTERNAL as an error, keeps the incident whatever the sampling, and reports it with the trace id', async () => {
    const { memory, tracer, report, runtime } = setup();
    const answer = await tracedCall(
      echo,
      { n: 13 },
      runtime,
      tracer,
      formatTraceparent({ ...parent, sampled: false }),
    );
    expect(answer).toEqual({ ok: false, error: { code: 'INTERNAL', errorId: 'err-7' } });
    expect(report).toHaveBeenCalledWith(
      expect.objectContaining({ errorId: 'err-7', stage: 'handler' }),
      parent.traceId,
    );
    await tracer.flush();
    // The call was not sampled: only the incident is kept, in the caller's trace.
    expect(memory.spans()).toMatchObject([
      {
        name: 'incident',
        traceId: parent.traceId,
        status: 'error',
        attributes: { 'afa.fn': 'echo', 'afa.error_id': 'err-7', 'afa.stage': 'handler' },
      },
    ]);
    expect(JSON.stringify(memory.spans())).not.toContain('hunter2');
  });

  it('answers what the server function answers when the telemetry itself breaks', async () => {
    const { runtime } = setup();
    const broken = createTracer({
      exporter: () => {
        throw new Error('collector down');
      },
      clock: {
        now: () => {
          throw new Error('no clock');
        },
        after: () => () => {},
      },
      ids: sequentialIds(),
      sampleRate: 1,
    });
    await expect(tracedCall(echo, { n: 2 }, runtime, broken, 'garbage')).resolves.toEqual({
      ok: true,
      value: { n: 2 },
    });
    const throwing = {
      ...broken,
      startSpan: () => {
        throw new Error('tracer bug');
      },
    };
    await expect(tracedCall(echo, { n: 2 }, runtime, throwing, undefined)).resolves.toEqual({
      ok: true,
      value: { n: 2 },
    });
  });
});
