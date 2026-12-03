---
name: change-prompt
description: Changes a released prompt of the generative UI (apps/web/src/ai/prompts/<id>/v<n>.md) or adds an eval case (apps/web/src/ai/evals/cases/), following "Changing a prompt", "Adding an eval case" and "Generative UI" in AGENTS.md. Use when asked to improve, reword or fix what the model is told, to add a regression case for something a model did, or to change an eval threshold.
---

# Change a prompt

The golden paths are "Changing a prompt" and "Adding an eval case" in `AGENTS.md`; this skill is
their checklist. A released prompt file is never edited: evals, traces and recordings name the
version they ran with. A rule that must hold whatever the model does (a limit, a refused tool)
does not belong in a prompt: it belongs in the registry or the agent loop, with a test.

## Inputs

- What the model did wrong, as a case: the request and the turns, recorded or written by hand.
- Whether the fix is the prompt's at all, or a guarantee the code is missing.

## Steps

1. Write the case first: `apps/web/src/ai/evals/cases/<case>.json`, `"source": "hand-written"`,
   with the blocks and rejections the draft must end with in `expected`. Run `npm run eval` and
   watch it fail for the reason you expect.
2. If the fix is a prompt change: add `prompts/<id>/v<n+1>.md`, pin its fingerprint in `RELEASED`
   of `prompts.contract.test.ts` (the failure prints it) and point `PROMPTS` at it.
3. Update every case's prompt key and fingerprint: record them again with
   `EVAL_RECORD=1 npm run eval:live` when a key is available (it costs money: say so first), or
   check each hand-written case's turns still make sense under the new prompt.
4. Never lower `EVAL_THRESHOLDS` to make a case pass. A threshold changes in its own commit, with
   the report before and after.
5. Run `npm run verify`.

## Done when

- `npm run eval` passes and prints the report; `invented rejected` and `schema conformance` are
  1.000.
- No released prompt file changed (`git diff --stat` shows only new `v<n>.md` files).
