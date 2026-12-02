import { ServerFunctionDefinitionError } from './errors';

/** Why a policy refused. Each is a code of the contract the client can act on. */
export type DenialCode = 'UNAUTHENTICATED' | 'FORBIDDEN' | 'RATE_LIMITED';

export type Decision =
  | { readonly allow: true }
  | { readonly allow: false; readonly code: DenialCode };

const ALLOW: Decision = Object.freeze({ allow: true });

export function deny(code: DenialCode): Decision {
  return { allow: false, code };
}

/**
 * Who may call a server function. `P` is the principal the session port returns, `I` the
 * validated input the policy may read (ownership: "is this page yours?"), and `A` what the
 * handler receives: `P` when the policy requires a principal, `P | null` when it does not.
 */
export interface Policy<P, I, A extends P | null> {
  /** Kebab-case. The pinned list of server functions names each one's policy. */
  readonly name: string;
  /** With `true`, a call without a principal is UNAUTHENTICATED before its input is read. */
  readonly requiresPrincipal: boolean;
  readonly decide: (principal: A, input: I) => Decision | Promise<Decision>;
}

/** Only `definePolicy` makes a policy: a hand-written object is refused at definition. */
const policies = new WeakSet<object>();

export function isPolicy(value: unknown): boolean {
  return typeof value === 'object' && value !== null && policies.has(value);
}

const POLICY_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

interface PolicyConfig<A, I> {
  readonly name: string;
  readonly decide: (principal: A, input: I) => Decision | Promise<Decision>;
}

export function definePolicy<P, I = unknown>(
  config: PolicyConfig<P, I> & { readonly requiresPrincipal: true },
): Policy<P, I, P>;
export function definePolicy<P, I = unknown>(
  config: PolicyConfig<P | null, I> & { readonly requiresPrincipal: false },
): Policy<P, I, P | null>;
export function definePolicy<P, I>(
  config: PolicyConfig<never, I> & { readonly requiresPrincipal: boolean },
): Policy<P, I, P | null> {
  if (typeof config.name !== 'string' || !POLICY_NAME.test(config.name)) {
    throw new ServerFunctionDefinitionError(
      'INVALID_POLICY_NAME',
      `policy name ${JSON.stringify(config.name)} is not kebab-case.`,
    );
  }
  const policy = Object.freeze({
    name: config.name,
    requiresPrincipal: config.requiresPrincipal === true,
    decide: config.decide,
  });
  policies.add(policy);
  // Sound by the order of `call` in defineServerFunction: with `requiresPrincipal`, `decide` is
  // reached only once the principal is known not to be null, so a `decide` written for `P` never
  // sees `null`. The overloads above are the public types; this is their one erasure.
  return policy as Policy<P, I, P | null>;
}

/**
 * The explicit public policy: anyone may call, signed in or not. There is no implicit public
 * function; writing `anyone()` is the decision, and the pinned list shows it as `public`.
 */
export function anyone<P>(): Policy<P, unknown, P | null> {
  return definePolicy<P>({ name: 'public', requiresPrincipal: false, decide: () => ALLOW });
}
