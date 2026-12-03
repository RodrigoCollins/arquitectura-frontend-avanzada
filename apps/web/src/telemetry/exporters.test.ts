import type { SpanRecord } from '@afa/telemetry';
import { describe, expect, it, vi } from 'vitest';
import { consoleExporter, otlpHttpExporter, sampleRateOf, serverExporter } from './exporters';
import { randomIds } from './random-ids';

const span: SpanRecord = {
  traceId: '4bf92f3577b34da6a3ce929d0e0e4736',
  spanId: '00f067aa0ba902b7',
  parentSpanId: null,
  name: 'server_function syncCart',
  kind: 'server',
  startMs: 1_000,
  endMs: 1_012,
  status: 'ok',
  attributes: { 'afa.fn': 'syncCart', 'afa.outcome': 'ok' },
  events: [],
  links: [],
  dropped: { attributes: 0, events: 0, links: 0 },
};

describe('consoleExporter', () => {
  it('writes one line per span: trace, span, name, status, duration, attributes', () => {
    const lines: string[] = [];
    consoleExporter((line) => lines.push(line), 'afa-web')([span]);
    expect(lines).toEqual([
      '[trace afa-web] 4bf92f3577b34da6a3ce929d0e0e4736 00f067aa0ba902b7 server_function syncCart ok 12ms {"afa.fn":"syncCart","afa.outcome":"ok"}',
    ]);
  });
});

describe('otlpHttpExporter', () => {
  it('posts the OTLP/JSON request to the collector', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    await otlpHttpExporter('https://collector.example/v1/traces', fetch, 'afa-browser')([span]);
    const [url, init] = fetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://collector.example/v1/traces');
    expect(init).toMatchObject({ method: 'POST', headers: { 'content-type': 'application/json' } });
    const body = JSON.parse(String(init.body));
    expect(body.resourceSpans[0].resource.attributes).toEqual([
      { key: 'service.name', value: { stringValue: 'afa-browser' } },
    ]);
    expect(body.resourceSpans[0].scopeSpans[0].spans[0].name).toBe('server_function syncCart');
  });

  it('rejects when the collector refuses, so the tracer counts the lost batch', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 503 }));
    await expect(
      otlpHttpExporter('https://collector.example/v1/traces', fetch, 'afa-web')([span]),
    ).rejects.toThrow('503');
  });
});

describe('serverExporter', () => {
  it('posts to AFA_OTLP_TRACES_URL when it is an http(s) URL without credentials, and logs otherwise', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 200 }));
    const log = vi.fn();
    const env = (url?: string) => (url === undefined ? {} : { AFA_OTLP_TRACES_URL: url });
    await serverExporter(env('https://collector.example/v1/traces'), fetch, log, 'afa-web')([span]);
    expect(fetch).toHaveBeenCalledOnce();
    await serverExporter(env('file:///etc/passwd'), fetch, log, 'afa-web')([span]);
    // Node's fetch refuses a URL with credentials: every export would fail, counted and unseen.
    await serverExporter(
      env('https://user:pass@collector.example/v1/traces'),
      fetch,
      log,
      'afa-web',
    )([span]);
    await serverExporter(env(), fetch, log, 'afa-web')([span]);
    expect(fetch).toHaveBeenCalledOnce();
    expect(log).toHaveBeenCalledTimes(3);
  });
});

describe('sampleRateOf', () => {
  it.each([
    [undefined, 0.1],
    ['0.25', 0.25],
    ['1', 1],
    ['0', 0],
    ['1.5', 0.1],
    ['-1', 0.1],
    ['half', 0.1],
    ['', 0.1],
  ])('reads %j as %d', (raw, rate) => {
    expect(sampleRateOf(raw, 0.1)).toBe(rate);
  });
});

describe('randomIds', () => {
  it('writes lowercase hex of 16 and 8 random bytes', () => {
    const ids = randomIds((bytes) => bytes.map((_, index) => (index * 37 + 11) % 256));
    expect(ids.traceId()).toMatch(/^[0-9a-f]{32}$/);
    expect(ids.spanId()).toMatch(/^[0-9a-f]{16}$/);
    expect(randomIds((bytes) => bytes.fill(255)).spanId()).toBe('ffffffffffffffff');
  });
});
