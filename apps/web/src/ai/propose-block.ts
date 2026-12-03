import {
  admitToolCall,
  type BlockIssue,
  type DefinitionsOf,
  type GenerativeRejection,
  type Registry,
} from '@afa/registry';
import type { ExampleRegistry } from '@afa/registry/blocks';
import { defineServerFunction, fail, MAX_ISSUES, ok } from '@afa/server-functions';
import { z } from 'zod';
import { draftEditor } from '../server-functions/policies';

/**
 * One tool call as a model writes it (`toToolDefinitions` named the tools). The name is checked
 * here; the input stays unknown until the block registry validates it as the block's props.
 */
export const toolCallInput = z.object({ name: z.string().max(64), input: z.unknown() });

/**
 * Why a proposed block was refused, without the input: the reason kind and the schema issues. A
 * call over the size limits is `oversized`, refused before the schema reads it.
 */
function rejectionOf(rejection: GenerativeRejection) {
  if (rejection.kind === 'unknown-tool') return fail({ code: 'UNKNOWN_TOOL' });
  const reason = rejection.kind === 'rejected' ? rejection.reason : null;
  const issues: readonly BlockIssue[] =
    reason?.kind === 'invalid-props' || reason?.kind === 'migration-failed' ? reason.issues : [];
  return fail({
    code: 'REJECTED_BLOCK',
    reason: reason?.kind ?? rejection.kind,
    issues: issues.slice(0, MAX_ISSUES).map(({ message, path }) => ({
      message,
      path: path.map((key) => (typeof key === 'number' ? key : String(key))),
    })),
  });
}

/**
 * The AI boundary: a model's tool call becomes a block only through the same two gates as any
 * other untrusted input. The server function contract (the editor's policy, the call's shape,
 * no thrown error, plain data out) and then `admitToolCall` (the catalog, the size limits and the
 * block's schema). A prompt
 * injection in the props is a string like any other: it is validated, stored and rendered as
 * text, never followed. Nothing here publishes: the editor does, with `publishBlock`.
 */
export function proposeBlockFunction(registry: Registry<DefinitionsOf<ExampleRegistry>>) {
  return defineServerFunction({
    name: 'proposeBlock',
    input: toolCallInput,
    policy: draftEditor,
    handler: async (call) => {
      const admitted = await admitToolCall(registry, call);
      return admitted.ok ? ok(admitted.value) : rejectionOf(admitted.error);
    },
  });
}
