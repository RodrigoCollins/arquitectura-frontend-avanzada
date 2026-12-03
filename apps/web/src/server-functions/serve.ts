import 'server-only';
import {
  type AnyServerFunction,
  type Incident,
  type ResultOf,
  redactIncident,
} from '@afa/server-functions';
import { serverTracer } from '../telemetry/server-telemetry';
import { tracedCall } from '../telemetry/traced-call';
import type { EditorPrincipal } from './policies';
import { draftModeSession } from './session';

/**
 * Logs an internal failure on the server, with the id the client was given and the trace it
 * belongs to: its class and stack frames, never its message (`redactIncident`; see "Security
 * rules" in AGENTS.md).
 */
export function reportIncident(incident: Incident, traceId: string | null = null): void {
  const { errorId, fn, stage } = incident;
  const trace = traceId === null ? '' : `, trace ${traceId}`;
  console.error(
    `[server-function] ${fn} failed at ${stage} (error ${errorId}${trace})`,
    redactIncident(incident),
  );
}

const runtime = { session: draftModeSession, report: reportIncident };

/**
 * Runs a server function for a request: the only thing a `'use server'` export does. The input
 * stays `unknown`; the function's schema decides what it is. `traceparent` is the caller's trace
 * context, as untrusted as the input: the server function's span continues it when it reads as
 * one (`tracedCall`).
 */
export function serve<F extends AnyServerFunction<EditorPrincipal>>(
  fn: F,
  raw: unknown,
  traceparent?: unknown,
): Promise<ResultOf<F>> {
  return tracedCall(fn, raw, runtime, serverTracer, traceparent);
}

/**
 * The text fields of a form, as a plain object for the schema. A file is left out: no server
 * function of the app takes one, and the schema then reports the field as missing.
 */
export function fieldsOf(formData: FormData): Record<string, string> {
  const fields: Record<string, string> = {};
  for (const [key, value] of formData) if (typeof value === 'string') fields[key] = value;
  return fields;
}
