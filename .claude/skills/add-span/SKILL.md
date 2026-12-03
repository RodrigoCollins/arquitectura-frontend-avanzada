---
name: add-span
description: Adds a span, an event or a recorded error to the page builder's traces (@afa/telemetry, apps/web/src/telemetry) without leaking personal data or breaking the route budgets, following "Adding a span" and "Observability (chapter 15)" in AGENTS.md. Use when asked to trace an interaction, instrument a server call or a model call, record a fallback or an error, or add an attribute to telemetry.
---

# Add a span

The golden path is "Adding a span" in `AGENTS.md`; this skill is its checklist. A new attribute
key is a decision about what leaves the app: if the value could name a person, a cart or a
secret, it does not go in telemetry at all, and that is the answer, not a step of this skill. Run
each test red before making it green.

## Inputs

- The operation the span measures, and where its trace comes from: a parent span in the same
  runtime, a `traceparent` the caller sent, or a new trace (an interaction).
- What a reader of the trace needs to know about it: an outcome code, a count, a class of error.
  Never a message, an input or an id of a person.
- Whether it must be kept whatever the sampling (an error, a fallback, a lost state): then it is
  `tracer.record`, not a span.

## Steps

1. Write the test first with `memoryExporter`, `manualClock` and `sequentialIds` from
   `@afa/telemetry/testing`: the span's name, kind, parent, status and attributes, and that a
   value from the input is not in `JSON.stringify(memory.spans())`.
2. Name it `<operation>[ <identifier>]`. Pass the parent's context; a request to another service
   carries `formatTraceparent(span.context)`, and a `'use server'` export passes it to `serve` as
   its own parameter.
3. Set only keys of `ATTRIBUTES` (`packages/telemetry/src/attributes.ts`). A new key gets a row
   with the narrowest kind; the type test in `attributes.test-d.ts` and the property test of
   `attributes.test.ts` hold every kind to no spaces and no `@`.
4. End it once: `error` only when the operation failed, not for a domain answer.
5. A model call goes through `traceModelCall`, with the price passed in, never guessed.
6. In the browser, run `npm run measure:routes` (the tracer ships in every route). Then
   `npm run verify`; delete `apps/web/.next` after.

## Done when

- `telemetry.contract.test.ts` passes: every server function in its span, every fallback
  recorded, no exported field outside the allow-list, no request value in what is exported.
- `telemetry-budget.contract.test.ts` passes: the sample rate and the largest span still fit.
- The route budgets pass, or the budget moved in its own commit with the measurement.
