import { describe, expectTypeOf, it } from 'vitest';
import { z } from 'zod';
import {
  anyone,
  definePolicy,
  defineServerFunction,
  fail,
  type InputOf,
  ok,
  type ResultOf,
  type ServerFunctionError,
} from '.';

interface User {
  readonly id: string;
}

const signedIn = definePolicy<User>({
  name: 'signed-in',
  requiresPrincipal: true,
  decide: () => ({ allow: true }),
});

const schema = z.object({ title: z.string(), draft: z.boolean().default(true) });

const save = defineServerFunction({
  name: 'save',
  input: schema,
  policy: signedIn,
  handler: async (input, { principal }) => {
    expectTypeOf(input).toEqualTypeOf<{ title: string; draft: boolean }>();
    expectTypeOf(principal).toEqualTypeOf<User>();
    return input.title === '' ? fail({ code: 'EMPTY_TITLE' }) : ok({ saved: input.title });
  },
});

describe('defineServerFunction types', () => {
  it('infers the handler input from the schema output, and the caller input from its input', () => {
    expectTypeOf<InputOf<typeof save>>().toEqualTypeOf<{
      title: string;
      draft?: boolean | undefined;
    }>();
  });

  it('types the result through to the caller: the value, the domain error and the contract errors', () => {
    expectTypeOf<ResultOf<typeof save>>().toEqualTypeOf<
      | { readonly ok: true; readonly value: { readonly saved: string } }
      | {
          readonly ok: false;
          readonly error: { readonly code: 'EMPTY_TITLE' } | ServerFunctionError;
        }
    >();
  });

  it('gives a public function a principal that may be null', () => {
    defineServerFunction({
      name: 'ping',
      input: z.null(),
      policy: anyone<User>(),
      handler: async (_input, { principal }) => {
        expectTypeOf(principal).toEqualTypeOf<User | null>();
        return ok(null);
      },
    });
  });

  it('rejects a value that is not plain data', () => {
    defineServerFunction({
      name: 'leaky',
      input: z.null(),
      policy: signedIn,
      // @ts-expect-error a function cannot cross to the client
      handler: async () => ok({ run: () => 1 }),
    });
    defineServerFunction({
      name: 'dated',
      input: z.null(),
      policy: signedIn,
      // @ts-expect-error a Date is a class instance: send an ISO string
      handler: async () => ok(new Date()),
    });
  });

  it('rejects a domain error that takes a code of the contract', () => {
    defineServerFunction({
      name: 'forged',
      input: z.null(),
      policy: signedIn,
      // @ts-expect-error INTERNAL belongs to defineServerFunction
      handler: async () => fail({ code: 'INTERNAL' }),
    });
  });

  it('requires a policy', () => {
    // @ts-expect-error no implicit public: say `anyone()` to mean it
    defineServerFunction({ name: 'open', input: z.null(), handler: async () => ok(null) });
  });
});
