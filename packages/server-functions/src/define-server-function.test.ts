import { describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import {
  anyone,
  definePolicy,
  defineServerFunction,
  deny,
  fail,
  type HandlerResult,
  isServerFunction,
  MAX_ISSUES,
  ok,
  SafeMessageError,
  ServerFunctionDefinitionError,
  type ServerRuntime,
} from '.';

interface User {
  readonly id: string;
  readonly role: 'editor' | 'viewer';
}

const editor: User = { id: 'u-1', role: 'editor' };
const viewer: User = { id: 'u-2', role: 'viewer' };

const editorsOnly = definePolicy<User>({
  name: 'editor',
  requiresPrincipal: true,
  decide: (user) => (user.role === 'editor' ? { allow: true } : deny('FORBIDDEN')),
});

const renameSchema = z.object({ id: z.string().regex(/^[a-z-]+$/), title: z.string().max(20) });

const runtime = (user: User | null, overrides: Partial<ServerRuntime<User>> = {}) => {
  const report = vi.fn();
  return {
    report,
    runtime: {
      session: { current: async () => user },
      report,
      errorId: () => 'err-1',
      ...overrides,
    } satisfies ServerRuntime<User>,
  };
};

type RenameHandler = (input: { id: string; title: string }) => Promise<HandlerResult>;

const renamePage = (handler: RenameHandler = vi.fn(async (input) => ok(input))) =>
  defineServerFunction({ name: 'renamePage', input: renameSchema, policy: editorsOnly, handler });

describe('defineServerFunction', () => {
  it('runs the handler with the validated input and returns its value', async () => {
    const handler = vi.fn(async (input: { id: string; title: string }) => ok(input.title));
    const rename = renamePage(handler);
    await expect(
      rename.call({ id: 'home', title: 'Home' }, runtime(editor).runtime),
    ).resolves.toEqual({ ok: true, value: 'Home' });
    expect(handler).toHaveBeenCalledWith({ id: 'home', title: 'Home' }, { principal: editor });
  });

  it('answers UNAUTHENTICATED without a principal, before it reads the input', async () => {
    const handler = vi.fn();
    const input = {
      get id(): string {
        throw new Error('the input was read');
      },
    };
    await expect(renamePage(handler).call(input, runtime(null).runtime)).resolves.toEqual({
      ok: false,
      error: { code: 'UNAUTHENTICATED' },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('answers INVALID_INPUT with each issue, never running the handler', async () => {
    const handler = vi.fn();
    const result = await renamePage(handler).call(
      { id: 'Not Valid', title: 'x'.repeat(21) },
      runtime(editor).runtime,
    );
    expect(result.ok).toBe(false);
    expect(!result.ok && result.error.code).toBe('INVALID_INPUT');
    expect(!result.ok && result.error.code === 'INVALID_INPUT' && result.error.issues).toEqual([
      { message: expect.any(String), path: ['id'] },
      { message: expect.any(String), path: ['title'] },
    ]);
    expect(handler).not.toHaveBeenCalled();
  });

  it(`returns at most ${MAX_ISSUES} issues`, async () => {
    const many = defineServerFunction({
      name: 'many',
      input: z.array(z.string()),
      policy: anyone<User>(),
      handler: async () => ok(null),
    });
    const result = await many.call(Array(100).fill(1), runtime(null).runtime);
    expect(!result.ok && result.error.code === 'INVALID_INPUT' && result.error.issues).toHaveLength(
      MAX_ISSUES,
    );
  });

  it('answers what the policy denies, never running the handler', async () => {
    const handler = vi.fn();
    await expect(
      renamePage(handler).call({ id: 'home', title: 'Home' }, runtime(viewer).runtime),
    ).resolves.toEqual({ ok: false, error: { code: 'FORBIDDEN' } });
    const limited = defineServerFunction({
      name: 'limited',
      input: z.null(),
      policy: definePolicy<User>({
        name: 'limited',
        requiresPrincipal: false,
        decide: () => deny('RATE_LIMITED'),
      }),
      handler,
    });
    await expect(limited.call(null, runtime(null).runtime)).resolves.toEqual({
      ok: false,
      error: { code: 'RATE_LIMITED' },
    });
    expect(handler).not.toHaveBeenCalled();
  });

  it('gives the policy the validated input, so it can check ownership', async () => {
    const decide = vi.fn((user: User, input: { id: string }) =>
      input.id === `${user.id}-page` ? ({ allow: true } as const) : deny('FORBIDDEN'),
    );
    const owner = definePolicy<User, { id: string }>({
      name: 'owner',
      requiresPrincipal: true,
      decide,
    });
    const rename = defineServerFunction({
      name: 'renameOwn',
      input: z.object({ id: z.string() }),
      policy: owner,
      handler: async () => ok('renamed'),
    });
    await expect(rename.call({ id: 'u-1-page' }, runtime(editor).runtime)).resolves.toEqual({
      ok: true,
      value: 'renamed',
    });
    await expect(rename.call({ id: 'u-2-page' }, runtime(editor).runtime)).resolves.toEqual({
      ok: false,
      error: { code: 'FORBIDDEN' },
    });
  });

  it('lets a public function run without a principal, saying so with its policy', async () => {
    const ping = defineServerFunction({
      name: 'ping',
      input: z.null(),
      policy: anyone<User>(),
      handler: async (_input, { principal }) => ok(principal === null ? 'anonymous' : principal.id),
    });
    expect(ping.policy.name).toBe('public');
    await expect(ping.call(null, runtime(null).runtime)).resolves.toEqual({
      ok: true,
      value: 'anonymous',
    });
  });

  it('turns a session that answers undefined into null, the "nobody" the types promise', async () => {
    const seen: unknown[] = [];
    const whoAmI = defineServerFunction({
      name: 'whoAmI',
      input: z.null(),
      policy: definePolicy<User>({
        name: 'anyone-signed-or-not',
        requiresPrincipal: false,
        decide: (principal) => {
          seen.push(principal);
          return { allow: true };
        },
      }),
      handler: async (_input, { principal }) => {
        seen.push(principal);
        return ok(principal === null ? 'anonymous' : principal.id);
      },
    });
    // A JavaScript adapter, or one typed loosely, may resolve with no value at all.
    const loose = { current: async () => undefined } as unknown as ServerRuntime<User>['session'];
    await expect(whoAmI.call(null, runtime(null, { session: loose }).runtime)).resolves.toEqual({
      ok: true,
      value: 'anonymous',
    });
    expect(seen).toEqual([null, null]);
  });

  it('returns a domain error of the handler as it is', async () => {
    const rename = renamePage(vi.fn(async () => fail({ code: 'UNKNOWN_PAGE', id: 'home' })));
    await expect(
      rename.call({ id: 'home', title: 'Home' }, runtime(editor).runtime),
    ).resolves.toEqual({ ok: false, error: { code: 'UNKNOWN_PAGE', id: 'home' } });
  });

  describe('INTERNAL: the client gets an error id, the server log gets the error', () => {
    const secret = 'db password is hunter2';
    const cases: [string, (overrides: Partial<ServerRuntime<User>>) => Promise<unknown>][] = [
      [
        'the session port throws',
        (overrides) =>
          renamePage().call(
            { id: 'home', title: 'Home' },
            runtime(editor, {
              ...overrides,
              session: {
                current: async () => {
                  throw new Error(secret);
                },
              },
            }).runtime,
          ),
      ],
      [
        'the handler throws',
        (overrides) =>
          renamePage(
            vi.fn(async () => {
              throw new Error(secret);
            }),
          ).call({ id: 'home', title: 'Home' }, runtime(editor, overrides).runtime),
      ],
      [
        'the policy throws',
        (overrides) =>
          defineServerFunction({
            name: 'throwingPolicy',
            input: z.null(),
            policy: definePolicy<User>({
              name: 'throws',
              requiresPrincipal: false,
              decide: () => {
                throw new Error(secret);
              },
            }),
            handler: async () => ok(null),
          }).call(null, runtime(editor, overrides).runtime),
      ],
    ];

    it.each(cases)('when %s', async (_, run) => {
      const report = vi.fn();
      const result = await run({ report, errorId: () => 'err-42' });
      expect(result).toEqual({ ok: false, error: { code: 'INTERNAL', errorId: 'err-42' } });
      expect(JSON.stringify(result)).not.toContain('hunter2');
      expect(report).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          errorId: 'err-42',
          fn: expect.any(String),
          error: expect.any(Error),
        }),
      );
    });

    it('fails closed when the policy answers something that is not a decision', async () => {
      const loose = definePolicy<User>({
        name: 'loose',
        requiresPrincipal: false,
        decide: () => 'yes' as never,
      });
      const handler = vi.fn();
      const fn = defineServerFunction({ name: 'loose', input: z.null(), policy: loose, handler });
      const { runtime: rt, report } = runtime(editor);
      await expect(fn.call(null, rt)).resolves.toEqual({
        ok: false,
        error: { code: 'INTERNAL', errorId: 'err-1' },
      });
      expect(handler).not.toHaveBeenCalled();
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({ stage: 'policy', error: new SafeMessageError('not a decision') }),
      );
    });

    it.each([
      ['a function', () => ok(() => 1)],
      ['a class instance', () => ok(new Date(0))],
      ['a Map inside an object', () => ok({ seen: new Map() })],
      ['a value that is not a Result', () => 'done'],
      ['an error with a reserved code', () => fail({ code: 'INTERNAL', errorId: 'forged' })],
      ['an error without a constant-case code', () => fail({ code: 'oops' })],
    ])('when the handler returns %s', async (_, value) => {
      const fn = renamePage(vi.fn(async () => value() as never));
      const { runtime: rt, report } = runtime(editor);
      await expect(fn.call({ id: 'home', title: 'Home' }, rt)).resolves.toEqual({
        ok: false,
        error: { code: 'INTERNAL', errorId: 'err-1' },
      });
      expect(report).toHaveBeenCalledWith(
        expect.objectContaining({ stage: 'output', error: expect.any(SafeMessageError) }),
      );
    });

    it('when the schema itself throws', async () => {
      const throwing = z.string().refine(() => {
        throw new Error(secret);
      });
      const fn = defineServerFunction({
        name: 'throwingSchema',
        input: throwing,
        policy: anyone<User>(),
        handler: async () => ok(null),
      });
      const { runtime: rt, report } = runtime(null);
      await expect(fn.call('x', rt)).resolves.toEqual({
        ok: false,
        error: { code: 'INTERNAL', errorId: 'err-1' },
      });
      expect(report).toHaveBeenCalledWith(expect.objectContaining({ stage: 'validate' }));
    });

    it('still answers when the reporter or the id generator throws', async () => {
      const fn = renamePage(
        vi.fn(async () => {
          throw new Error(secret);
        }),
      );
      const result = await fn.call(
        { id: 'home', title: 'Home' },
        runtime(editor, {
          report: () => {
            throw new Error('log down');
          },
          errorId: () => {
            throw new Error('no entropy');
          },
        }).runtime,
      );
      expect(result).toEqual({ ok: false, error: { code: 'INTERNAL', errorId: 'unavailable' } });
    });

    it('uses a random UUID as the error id by default', async () => {
      const fn = renamePage(
        vi.fn(async () => {
          throw new Error(secret);
        }),
      );
      const result = await fn.call(
        { id: 'home', title: 'Home' },
        { session: { current: async () => editor }, report: () => {} },
      );
      expect(!result.ok && result.error.code === 'INTERNAL' && result.error.errorId).toMatch(
        /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
      );
    });
  });

  it('marks what it defines, so a contract test can find a function that skipped it', () => {
    expect(isServerFunction(renamePage())).toBe(true);
    expect(isServerFunction({ name: 'renamePage', call: async () => ok(null) })).toBe(false);
  });
});

describe('definition errors, at module load', () => {
  const valid = {
    name: 'renamePage',
    input: renameSchema,
    policy: editorsOnly,
    handler: async () => ok(null),
  };

  it.each([
    ['INVALID_NAME', { ...valid, name: 'rename-page' }],
    ['INVALID_NAME', { ...valid, name: `a${'b'.repeat(64)}` }],
    ['MISSING_INPUT', { ...valid, input: { parse: () => null } }],
    ['MISSING_POLICY', { ...valid, policy: undefined }],
    [
      'MISSING_POLICY',
      {
        ...valid,
        policy: { name: 'forged', requiresPrincipal: false, decide: () => ({ allow: true }) },
      },
    ],
    ['MISSING_HANDLER', { ...valid, handler: undefined }],
  ])('throws %s', (code, config) => {
    expect(() => defineServerFunction(config as never)).toThrow(
      expect.objectContaining({ name: 'ServerFunctionDefinitionError', code }),
    );
  });

  it('throws INVALID_POLICY_NAME for a policy name that is not kebab-case', () => {
    expect(() =>
      definePolicy<User>({
        name: 'Editor Only',
        requiresPrincipal: true,
        decide: () => ({ allow: true }),
      }),
    ).toThrow(ServerFunctionDefinitionError);
  });
});
