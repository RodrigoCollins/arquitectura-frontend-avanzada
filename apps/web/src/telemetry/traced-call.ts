import type { AnyServerFunction, Incident, ResultOf, ServerRuntime } from '@afa/server-functions';
import { parseTraceparent, type Span, type Tracer } from '@afa/telemetry';

/** What the host logs for an incident: the incident, and the trace it belongs to. */
export type IncidentReporter = (incident: Incident, traceId: string | null) => void;

/** A span that does nothing: what a call gets when the tracer itself throws. */
const NO_SPAN: Span = {
  context: {
    traceId: '0'.repeat(31).concat('1'),
    spanId: '0'.repeat(15).concat('1'),
    sampled: false,
  },
  setAttributes() {},
  addEvent() {},
  end() {},
};

/** Runs `run`, and swallows what it throws: telemetry must never change an answer. */
function quietly(run: () => void): void {
  try {
    run();
  } catch {
    // Observability is a side effect; the call's answer is the product.
  }
}

/**
 * Runs a server function inside a server span named `server_function <name>`. The span continues
 * the caller's trace when `traceparent` reads as one (the caller sent it: it is untrusted, and
 * anything else starts a new trace; its sampled flag counts only where the server's rate
 * agrees), names the outcome (`ok` or the error code) and is an error only for `INTERNAL`: a
 * domain error or a refusal is an answer, not a failure of the server. An incident is reported
 * with the trace id, and recorded in the trace whatever the sampling. The answer is the server
 * function's, also when the tracer breaks.
 */
export async function tracedCall<P, F extends AnyServerFunction<P>>(
  fn: F,
  raw: unknown,
  runtime: Omit<ServerRuntime<P>, 'report'> & { readonly report: IncidentReporter },
  tracer: Tracer,
  traceparent: unknown,
): Promise<ResultOf<F>> {
  let span = NO_SPAN;
  quietly(() => {
    span = tracer.startSpan(`server_function ${fn.name}`, {
      parent: parseTraceparent(traceparent),
      remote: true,
      kind: 'server',
      attributes: { 'afa.fn': fn.name, 'afa.policy': fn.policy.name },
    });
  });
  const traceId = span === NO_SPAN ? null : span.context.traceId;
  const answer = (await fn.call(raw, {
    ...runtime,
    report: (incident) => {
      quietly(() =>
        tracer.record('incident', {
          parent: span === NO_SPAN ? null : span.context,
          attributes: {
            'afa.fn': fn.name,
            'afa.error_id': incident.errorId,
            'afa.stage': incident.stage,
          },
        }),
      );
      runtime.report(incident, traceId);
    },
  })) as { readonly ok: boolean; readonly error?: { readonly code: string } };
  quietly(() => {
    const outcome = answer.ok ? 'ok' : (answer.error?.code ?? 'INTERNAL');
    span.setAttributes({ 'afa.outcome': outcome });
    span.end(outcome === 'INTERNAL' ? 'error' : answer.ok ? 'ok' : 'unset');
  });
  // `F` is the very function called: its `call` answers `ResultOf<F>` (see `serve`).
  return answer as ResultOf<F>;
}
