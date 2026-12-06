import { type SpanRecord, spansFrom } from '@afa/telemetry';
import { MAX_BEACON_BYTES } from './beacon';

/** The body, or `null` when it is longer than `max` bytes: read no further than that. */
async function boundedText(request: Request, max: number): Promise<string | null> {
  const reader = request.body?.getReader();
  if (reader === undefined) return '';
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }
  const bytes = new Uint8Array(size);
  let offset = 0;
  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(bytes);
}

/**
 * The browser's spans, received. Anyone can post here, so the request is read as untrusted
 * input: from this origin's pages when the browser says where it came from, at most
 * `MAX_BEACON_BYTES` (a declared length over it is refused before reading, and a stream is cut
 * there), JSON, and each span through `spansFrom` (every field checked, the attributes through
 * the allow-list again). The sink gets what was kept; its failure is not the
 * browser's problem, which has nothing to retry.
 */
export async function ingestTelemetry(
  request: Request,
  sink: (spans: readonly SpanRecord[]) => void | Promise<void>,
): Promise<Response> {
  // A beacon a page of another site made the browser send: not this origin's telemetry. A client
  // without fetch metadata (curl) sends no such header; the reading below holds for it too.
  const site = request.headers.get('sec-fetch-site');
  if (site !== null && site !== 'same-origin') return new Response(null, { status: 403 });
  const declared = Number(request.headers.get('content-length') ?? 0);
  if (declared > MAX_BEACON_BYTES) return new Response(null, { status: 413 });
  const text = await boundedText(request, MAX_BEACON_BYTES);
  if (text === null) return new Response(null, { status: 413 });
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return new Response(null, { status: 400 });
  }
  const { spans } = spansFrom(raw);
  if (spans.length === 0) return new Response(null, { status: 400 });
  try {
    await sink(spans);
  } catch {
    // The collector's outage is the server's to see (its own logs), not the visitor's.
  }
  return new Response(null, { status: 204 });
}
