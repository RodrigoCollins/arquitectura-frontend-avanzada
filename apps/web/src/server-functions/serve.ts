import 'server-only';
import {
  type AnyServerFunction,
  type Incident,
  type ResultOf,
  redactIncident,
  type ServerRuntime,
} from '@afa/server-functions';
import type { EditorPrincipal } from './policies';
import { draftModeSession } from './session';

/**
 * Logs an internal failure on the server, with the id the client was given: its class and stack
 * frames, never its message (`redactIncident`; see "Security rules" in AGENTS.md).
 */
export function reportIncident(incident: Incident): void {
  const { errorId, fn, stage } = incident;
  console.error(
    `[server-function] ${fn} failed at ${stage} (error ${errorId})`,
    redactIncident(incident),
  );
}

const runtime: ServerRuntime<EditorPrincipal> = {
  session: draftModeSession,
  report: reportIncident,
};

/**
 * Runs a server function for a request: the only thing a `'use server'` export does. The input
 * stays `unknown`; the function's schema decides what it is.
 */
export function serve<F extends AnyServerFunction<EditorPrincipal>>(
  fn: F,
  raw: unknown,
): Promise<ResultOf<F>> {
  // `F` is the very function called: its `call` answers `ResultOf<F>`, which the constraint
  // widened to `unknown`; this narrows it back to the function's own types.
  return fn.call(raw, runtime) as Promise<ResultOf<F>>;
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
