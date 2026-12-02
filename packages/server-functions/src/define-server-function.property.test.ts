import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { definePolicy, defineServerFunction, deny, ok, type ServerRuntime } from '.';

interface User {
  readonly role: 'editor' | 'viewer';
}

const schema = z.object({ id: z.string().min(1).max(32), count: z.number().int().min(0) });

const seen: unknown[] = [];
const save = defineServerFunction({
  name: 'save',
  input: schema,
  policy: definePolicy<User>({
    name: 'editor',
    requiresPrincipal: true,
    decide: (user) => (user.role === 'editor' ? { allow: true } : deny('FORBIDDEN')),
  }),
  handler: async (input) => {
    seen.push(input);
    return ok({ saved: input.id });
  },
});

const runtimeOf = (user: User | null): ServerRuntime<User> => ({
  session: { current: async () => user },
  report: () => {},
  errorId: () => 'err',
});

/**
 * An object whose `id` getter throws. `fc.toStringMethod` names it, so a failing run prints the
 * counterexample instead of throwing from the getter while fast-check formats it.
 */
const throwingGetter = Object.defineProperty(
  { [fc.toStringMethod]: () => '{ get id() { throw new Error("getter") } }' },
  'id',
  {
    enumerable: true,
    get() {
      throw new Error('getter');
    },
  },
);

/** Any value a caller could send, including objects whose getters throw. */
const hostile = fc.oneof(
  fc.anything(),
  fc.record({ id: fc.string(), count: fc.oneof(fc.integer(), fc.double(), fc.string()) }),
  fc.constant(throwingGetter),
);

const principal = fc.constantFrom<User | null>(null, { role: 'editor' }, { role: 'viewer' });

describe('defineServerFunction with untrusted input', () => {
  it('never rejects, and the handler sees only input the schema accepted', async () => {
    await fc.assert(
      fc.asyncProperty(hostile, principal, async (input, user) => {
        seen.length = 0;
        const result = await save.call(input, runtimeOf(user));
        expect(typeof result.ok).toBe('boolean');
        for (const value of seen) expect(schema.safeParse(value).success).toBe(true);
        if (result.ok) expect(user?.role).toBe('editor');
      }),
    );
  });

  it('answers only with codes of the contract, and an INTERNAL error carries an id alone', async () => {
    const codes = ['INVALID_INPUT', 'UNAUTHENTICATED', 'FORBIDDEN', 'RATE_LIMITED', 'INTERNAL'];
    await fc.assert(
      fc.asyncProperty(hostile, principal, async (input, user) => {
        const result = await save.call(input, runtimeOf(user));
        if (result.ok) return;
        expect(codes).toContain(result.error.code);
        if (result.error.code === 'INTERNAL') {
          expect(Object.keys(result.error).sort()).toEqual(['code', 'errorId']);
        }
      }),
    );
  });
});
