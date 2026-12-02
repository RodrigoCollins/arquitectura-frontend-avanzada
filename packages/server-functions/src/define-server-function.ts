import type { StandardSchemaV1 } from '@standard-schema/spec';
import {
  type InputIssue,
  RESERVED_CODES,
  type ReservedCode,
  ServerFunctionDefinitionError,
  type ServerFunctionError,
} from './errors';
import { isPlainData, type PlainData } from './plain-data';
import { type Decision, isPolicy, type Policy } from './policy';
import { SafeMessageError } from './redact';
import type { Result } from './result';

/** The port to the request's identity. The host implements it (a cookie, Draft Mode, a token). */
export interface Session<P> {
  /** The caller, or `null` when nobody is signed in. */
  readonly current: () => Promise<P | null>;
}

/** Where an internal failure happened. */
export type Stage = 'session' | 'validate' | 'policy' | 'handler' | 'output';

/** What the server log receives for an INTERNAL error. The client receives `errorId` only. */
export interface Incident {
  readonly errorId: string;
  /** The server function's name. */
  readonly fn: string;
  readonly stage: Stage;
  /**
   * The thrown value, or a `SafeMessageError` describing the bad output or decision. Never sent
   * to the client; `redactIncident` is what a log keeps of it.
   */
  readonly error: unknown;
}

/** What the host supplies on every call. */
export interface ServerRuntime<P> {
  readonly session: Session<P>;
  /** Logs an internal failure on the server. Errors it throws are swallowed. */
  readonly report: (incident: Incident) => void;
  /** The id the client may quote to support. Default: `crypto.randomUUID()`. */
  readonly errorId?: () => string;
}

/** A domain error: a CONSTANT_CASE code no contract error uses, plus plain data. */
export interface DomainError {
  readonly code: string;
  readonly [key: string]: PlainData;
}

/** What a handler may return: plain data, or a domain error. */
export type HandlerResult = Result<PlainData, DomainError>;

type ValueOf<R> = R extends { readonly ok: true; readonly value: infer V } ? V : never;
type ErrorOf<R> = R extends { readonly ok: false; readonly error: infer E } ? E : never;

/** `unknown` (no constraint) when no domain error takes a contract code; otherwise a type error. */
type NoReservedCode<R> = [
  Extract<ErrorOf<R> extends { readonly code: infer C } ? C : never, ReservedCode>,
] extends [never]
  ? unknown
  : { readonly handler: 'a domain error code must not be a contract code' };

export interface ServerFunctionConfig<S extends StandardSchemaV1, P, A extends P | null, R> {
  /** camelCase, at most 64 characters: the name in logs and in the pinned list. */
  readonly name: string;
  /** Validates the untrusted input. The handler receives its output. */
  readonly input: S;
  /** Required: there is no implicit public function (`anyone()` is the explicit one). */
  readonly policy: Policy<P, StandardSchemaV1.InferOutput<S>, A>;
  readonly handler: (
    input: StandardSchemaV1.InferOutput<S>,
    context: { readonly principal: A },
  ) => Promise<R>;
}

export interface ServerFunction<S extends StandardSchemaV1, P, O, E> {
  readonly name: string;
  readonly input: S;
  readonly policy: { readonly name: string; readonly requiresPrincipal: boolean };
  /**
   * Runs the function on untrusted input: session (an anonymous caller is UNAUTHENTICATED here
   * when the policy requires a principal), validation, policy, handler, output check.
   * Never throws and never rejects; every failure is an error of the contract.
   */
  readonly call: (
    raw: unknown,
    runtime: ServerRuntime<P>,
  ) => Promise<Result<O, E | ServerFunctionError>>;
}

/** Any server function whose session yields `P`: what a host's adapter accepts. */
export type AnyServerFunction<P> = ServerFunction<StandardSchemaV1, P, unknown, unknown>;

/** The input a well-behaved caller sends (the schema INPUT: defaults may be left out). */
export type InputOf<F> = F extends { readonly input: infer S extends StandardSchemaV1 }
  ? StandardSchemaV1.InferInput<S>
  : never;

/** What the caller receives. */
export type ResultOf<F> = F extends { readonly call: (...args: never[]) => Promise<infer R> }
  ? R
  : never;

/** Every server function `defineServerFunction` made: a contract test can tell them apart. */
const defined = new WeakSet<object>();

export function isServerFunction(value: unknown): boolean {
  return typeof value === 'object' && value !== null && defined.has(value);
}

const NAME = /^[a-z][A-Za-z0-9]*$/;
export const MAX_NAME_LENGTH = 64;
/** An answer carries at most this many issues: enough to fix a form, not an echo chamber for probing. */
export const MAX_ISSUES = 20;
const DOMAIN_CODE = /^[A-Z][A-Z0-9_]*$/;
const RESERVED = new Set<string>(RESERVED_CODES);

function isStandardSchema(value: unknown): value is StandardSchemaV1 {
  if (typeof value !== 'object' && typeof value !== 'function') return false;
  if (value === null) return false;
  const standard: unknown = (value as { '~standard'?: unknown })['~standard'];
  return (
    typeof standard === 'object' &&
    standard !== null &&
    'validate' in standard &&
    typeof standard.validate === 'function'
  );
}

function toIssues(issues: ReadonlyArray<StandardSchemaV1.Issue>): InputIssue[] {
  return issues.slice(0, MAX_ISSUES).map((issue) => ({
    message: String(issue.message),
    path: (issue.path ?? []).map((segment) => {
      const key = typeof segment === 'object' ? segment.key : segment;
      return typeof key === 'number' ? key : String(key);
    }),
  }));
}

function isDecision(value: unknown): value is Decision {
  if (typeof value !== 'object' || value === null) return false;
  const { allow, code } = value as { allow?: unknown; code?: unknown };
  return (
    allow === true ||
    (allow === false &&
      (code === 'UNAUTHENTICATED' || code === 'FORBIDDEN' || code === 'RATE_LIMITED'))
  );
}

/** Why a handler's answer cannot be sent, or `null` when it can. */
function outputProblem(value: unknown): string | null {
  if (!isPlainData(value)) return 'the handler returned something that is not plain data';
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    return 'the handler returned something that is not a Result';
  }
  const result = value as { ok?: unknown; error?: unknown };
  if (result.ok === true) return 'value' in result ? null : 'a success without a value';
  if (result.ok !== false) return 'the handler returned something that is not a Result';
  const error = result.error;
  if (typeof error !== 'object' || error === null || Array.isArray(error)) {
    return 'a domain error that is not an object';
  }
  const code = (error as { code?: unknown }).code;
  if (typeof code !== 'string' || !DOMAIN_CODE.test(code)) {
    // The code itself stays out: it is the handler's data, and this message is logged.
    return 'a domain error code that is not CONSTANT_CASE';
  }
  if (RESERVED.has(code)) return `a domain error that takes the contract code ${code}`;
  return null;
}

/**
 * Defines a server function: a public endpoint with a contract. On every call it reads the
 * principal through the session port, refuses an anonymous caller when the policy needs one
 * (before reading the input), validates the untrusted input with the Standard Schema, asks the
 * policy, runs the handler, and checks that the answer is plain data. It never throws or rejects:
 * an unexpected failure is INTERNAL with an error id, and the error itself goes to
 * `runtime.report` on the server.
 */
export function defineServerFunction<
  S extends StandardSchemaV1,
  P,
  A extends P | null,
  R extends HandlerResult,
>(
  config: ServerFunctionConfig<S, P, A, R> & NoReservedCode<R>,
): ServerFunction<S, P, ValueOf<R>, ErrorOf<R>> {
  const { name, input, policy, handler } = config;
  if (typeof name !== 'string' || !NAME.test(name) || name.length > MAX_NAME_LENGTH) {
    throw new ServerFunctionDefinitionError(
      'INVALID_NAME',
      `server function name ${JSON.stringify(name)} is not camelCase of at most ${MAX_NAME_LENGTH} characters.`,
    );
  }
  if (!isStandardSchema(input)) {
    throw new ServerFunctionDefinitionError(
      'MISSING_INPUT',
      `server function "${name}" has no Standard Schema for its input.`,
    );
  }
  if (!isPolicy(policy)) {
    throw new ServerFunctionDefinitionError(
      'MISSING_POLICY',
      `server function "${name}" has no policy made by definePolicy (anyone() for a public one).`,
    );
  }
  if (typeof handler !== 'function') {
    throw new ServerFunctionDefinitionError(
      'MISSING_HANDLER',
      `server function "${name}" has no handler.`,
    );
  }

  type Answer = Result<ValueOf<R>, ErrorOf<R> | ServerFunctionError>;
  const refuse = (error: ServerFunctionError): Answer => ({ ok: false, error });

  const call = async (raw: unknown, runtime: ServerRuntime<P>): Promise<Answer> => {
    const internal = (stage: Stage, error: unknown): Answer => {
      let errorId = 'unavailable';
      try {
        errorId = runtime.errorId === undefined ? crypto.randomUUID() : String(runtime.errorId());
      } catch {
        // An id that cannot be made must not hide the failure: the client still gets INTERNAL.
      }
      try {
        runtime.report({ errorId, fn: name, stage, error });
      } catch {
        // Observability must never change the answer.
      }
      return refuse({ code: 'INTERNAL', errorId });
    };

    let principal: P | null;
    try {
      // `?? null`: a session that resolves with no value means nobody, as the port's type says.
      principal = (await runtime.session.current()) ?? null;
    } catch (error) {
      return internal('session', error);
    }
    if (policy.requiresPrincipal && principal === null) {
      return refuse({ code: 'UNAUTHENTICATED' });
    }

    let validated: StandardSchemaV1.Result<unknown>;
    try {
      validated = await input['~standard'].validate(raw);
    } catch (error) {
      return internal('validate', error);
    }
    if (validated.issues !== undefined) {
      return refuse({ code: 'INVALID_INPUT', issues: toIssues(validated.issues) });
    }
    // The schema has accepted the value: this is the one place where the run-time check becomes
    // the static type the handler and the policy are written against.
    const value = validated.value as StandardSchemaV1.InferOutput<S>;
    // `requiresPrincipal` was checked above: the principal is `A` (`P`, or `P | null`).
    const caller = principal as A;

    let decision: unknown;
    try {
      decision = await policy.decide(caller, value);
    } catch (error) {
      return internal('policy', error);
    }
    if (!isDecision(decision)) return internal('policy', new SafeMessageError('not a decision'));
    if (!decision.allow) return refuse({ code: decision.code });

    let answer: unknown;
    try {
      answer = await handler(value, { principal: caller });
    } catch (error) {
      return internal('handler', error);
    }
    const problem = outputProblem(answer);
    if (problem !== null) return internal('output', new SafeMessageError(problem));
    // Checked by `outputProblem`: a Result of plain data whose error has a domain code.
    return answer as Answer;
  };

  const fn = Object.freeze({
    name,
    input,
    policy: Object.freeze({ name: policy.name, requiresPrincipal: policy.requiresPrincipal }),
    call,
  });
  defined.add(fn);
  return fn;
}
