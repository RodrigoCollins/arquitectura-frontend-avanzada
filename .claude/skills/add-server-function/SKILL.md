---
name: add-server-function
description: Adds a server function to the page builder (a mutation the browser calls as a Server Action, or a server-only entry point such as an agent's tool call) with defineServerFunction from @afa/server-functions, test first, with a validated input, an explicit policy and a typed Result that never throws, following "Adding a server function" and "Security rules" in AGENTS.md. Use when asked to add a Server Action, a form submission, a mutation, a 'use server' function, or an endpoint that takes model output.
---

# Add a server function

The golden path is "Adding a server function" in `AGENTS.md`; this skill is its checklist. Every
server function is a public endpoint: write it for a caller who skips the UI. Run each test red
before making it green.

## Inputs

- The name, camelCase (`renamePage`): the key in `serverFunctions` and, if the browser calls it,
  the name of its export in `apps/web/src/app/actions.ts`.
- The input: every field, with its bounds (string length and pattern, array size). Never an
  identity field: who calls comes from the session.
- Who may call it: an existing policy of `apps/web/src/server-functions/policies.ts`
  (`draftEditor`), a new one, or `anyone()` when it is truly public (say why in the change).
- The domain errors, CONSTANT_CASE (`UNKNOWN_PAGE`), none of the contract codes
  (`INVALID_INPUT`, `UNAUTHENTICATED`, `FORBIDDEN`, `RATE_LIMITED`, `INTERNAL`).
- Whether the browser calls it. A server-only function (an agent's tool call) is not exported.

## Steps

1. Write `<feature>/<name>.test.ts` first, calling `fn.call(raw, runtime)` with a fake `Session`
   and a `report` spy (model: `apps/web/src/preview/publish.test.ts`). Cover the success, each
   domain error, `UNAUTHENTICATED` with the ports untouched, `INVALID_INPUT` for hostile input
   (wrong types, oversized strings, path-like ids), and `INTERNAL` with no internal message in
   the answer when a port throws. For model output, add adversarial calls as in
   `apps/web/src/ai/propose-block.test.tsx`.
2. Write `export function <name>Function(ports)` returning
   `defineServerFunction({ name, input, policy, handler })`. The handler takes the validated
   input and `{ principal }`, and returns `ok(plainValue)` or `fail({ code, ...plain })`. Never
   return a stored record as it is, a `Date` (use an ISO string), a `Map` or a class instance.
3. A check that needs the input (ownership) goes in the policy's `decide`, which receives the
   validated input: write the policy with `definePolicy` in `policies.ts`.
4. Add the function to `serverFunctions` in `apps/web/src/server-functions/index.ts`. If the
   browser calls it, export it from `apps/web/src/app/actions.ts` exactly as
   `export async function <name>(…) { return serve(serverFunctions.<name>, fieldsOf(formData)); }`
   for a form, or with the parameter itself as the argument; nothing else, not even a call or an
   `await` inside the argument. Never a new `'use server'` file, never an inline
   `'use server'`.
5. Add `<name>: '<policy name>'` to `SERVER_FUNCTIONS` in
   `apps/web/src/server-functions/server-functions.contract.test.ts`.
6. In the island that calls it (listed in `CLIENT_ISLANDS`), switch on `error.code` with one
   message per code and show `errorId` for `INTERNAL` (model: `preview/publish-message.ts`). The
   island reads no `process.env` other than `NEXT_PUBLIC_*`.
7. Run `npm run verify` until green (it ends with `next build`); delete `apps/web/.next` after.

## Done when

- `server-functions.contract.test.ts` passes: the module, the delegation and the pinned policy.
- `client-boundary.contract.test.ts` passes: no server import and no server variable in a client
  bundle.
- `npm run typecheck` passes: the caller sees the exact value and error types.
- No test answer contains a thrown message, a stack or the raw input.
