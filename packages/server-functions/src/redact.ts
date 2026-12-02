import type { Incident, Stage } from './define-server-function';

/**
 * An error whose message its author wrote from constants: never from input, a record or a
 * secret. It is the one kind of error whose message `redactIncident` keeps. The server function
 * core throws it for its own checks ("not a decision", an output that cannot be sent).
 */
export class SafeMessageError extends Error {
  override readonly name: string = 'SafeMessageError';
}

/** What a log may keep of an incident. */
export interface RedactedIncident {
  readonly errorId: string;
  readonly fn: string;
  readonly stage: Stage;
  /** The error's class (`TypeError`), or the type of a thrown value that is not an Error. */
  readonly errorClass: string;
  /** Present only for a `SafeMessageError`. */
  readonly message?: string;
  /** The stack frames (`at …`), without the message the stack starts with. */
  readonly frames: readonly string[];
}

/** At most this many frames: enough to find the line, not a dump. */
export const MAX_FRAMES = 20;
const CLASS_NAME = /^[A-Za-z_$][\w$]{0,63}$/;
const FRAME = /^\s+at /;

/** Reads a property that may be a throwing getter. */
function read(value: object, key: 'name' | 'message' | 'stack'): unknown {
  try {
    return (value as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

/** The frames after the stack's header (`Name: message`); none when the header is not that. */
function framesOf(error: Error, name: unknown, message: unknown): string[] {
  const stack = read(error, 'stack');
  if (typeof stack !== 'string' || typeof name !== 'string' || typeof message !== 'string') {
    return [];
  }
  const header = message === '' ? name : `${name}: ${message}`;
  if (!stack.startsWith(`${header}\n`)) return [];
  return stack
    .slice(header.length + 1)
    .split('\n')
    .filter((line) => FRAME.test(line))
    .slice(0, MAX_FRAMES)
    .map((line) => line.trim());
}

/**
 * What the server log receives for an incident: the id, the function, the stage, the error's class
 * and its stack frames. Never the message of an error (a driver error may quote a connection
 * string, a validation library the input) unless it is a `SafeMessageError`, and never a thrown
 * value that is not an Error. It never throws.
 */
export function redactIncident({ errorId, fn, stage, error }: Incident): RedactedIncident {
  const base = { errorId, fn, stage };
  if (!(error instanceof Error)) {
    const kind = error === null ? 'null' : typeof error;
    return { ...base, errorClass: `${kind} (not an Error)`, frames: [] };
  }
  const name = read(error, 'name');
  const message = read(error, 'message');
  const errorClass = typeof name === 'string' && CLASS_NAME.test(name) ? name : 'Error';
  const frames = framesOf(error, name, message);
  return error instanceof SafeMessageError && typeof message === 'string'
    ? { ...base, errorClass, message, frames }
    : { ...base, errorClass, frames };
}
