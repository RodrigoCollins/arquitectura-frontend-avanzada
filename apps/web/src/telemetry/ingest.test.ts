import type { SpanRecord } from '@afa/telemetry';
import { describe, expect, it, vi } from 'vitest';
import { MAX_BEACON_BYTES } from './beacon';
import { ingestTelemetry } from './ingest';

const span: SpanRecord = {
  traceId: 'a'.repeat(32),
  spanId: 'b'.repeat(16),
  parentSpanId: null,
  name: 'sync.push',
  kind: 'client',
  startMs: 1_000,
  endMs: 1_040,
  status: 'ok',
  attributes: { 'afa.sync.batch': 1 },
  events: [],
  links: [],
  dropped: { attributes: 0, events: 0, links: 0 },
};

const post = (body: BodyInit, headers: Record<string, string> = {}) =>
  new Request('http://localhost/api/telemetry', {
    method: 'POST',
    body,
    headers,
    duplex: 'half',
  } as RequestInit);

describe('ingestTelemetry', () => {
  it('reads the spans as untrusted input and hands what it kept to the sink', async () => {
    const sink = vi.fn(async () => {});
    const forged = {
      ...span,
      spanId: 'c'.repeat(16),
      attributes: { 'afa.sync.batch': 1, 'user.email': 'ana@example.com' },
    };
    const response = await ingestTelemetry(
      post(JSON.stringify([span, forged, { traceId: 'nope' }])),
      sink,
    );
    expect(response.status).toBe(204);
    expect(sink).toHaveBeenCalledWith([
      span,
      {
        ...forged,
        attributes: { 'afa.sync.batch': 1 },
        dropped: { attributes: 1, events: 0, links: 0 },
      },
    ]);
  });

  it('refuses a body over the beacon limit, declared or streamed, before parsing it', async () => {
    const sink = vi.fn(async () => {});
    const big = 'x'.repeat(MAX_BEACON_BYTES + 1);
    expect(
      (await ingestTelemetry(post('[]', { 'content-length': String(MAX_BEACON_BYTES + 1) }), sink))
        .status,
    ).toBe(413);
    const stream = new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new TextEncoder().encode(big));
        controller.close();
      },
    });
    expect((await ingestTelemetry(post(stream), sink)).status).toBe(413);
    expect(sink).not.toHaveBeenCalled();
  });

  it('answers 400 to what is not JSON or holds no span it can read', async () => {
    const sink = vi.fn(async () => {});
    expect((await ingestTelemetry(post('{not json'), sink)).status).toBe(400);
    expect((await ingestTelemetry(post('{"spans":1}'), sink)).status).toBe(400);
    expect(sink).not.toHaveBeenCalled();
  });

  it('answers 204 when the sink fails: the browser has nothing to retry', async () => {
    const sink = vi.fn(async () => Promise.reject(new Error('collector down')));
    expect((await ingestTelemetry(post(JSON.stringify([span])), sink)).status).toBe(204);
  });

  it('refuses a beacon another site made a browser send', async () => {
    const sink = vi.fn();
    const response = await ingestTelemetry(
      post(JSON.stringify([span]), { 'sec-fetch-site': 'cross-site' }),
      sink,
    );
    expect(response.status).toBe(403);
    expect(sink).not.toHaveBeenCalled();
    expect(
      (
        await ingestTelemetry(
          post(JSON.stringify([span]), { 'sec-fetch-site': 'same-origin' }),
          sink,
        )
      ).status,
    ).toBe(204);
  });
});
