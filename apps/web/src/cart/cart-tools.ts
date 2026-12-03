import { type CartMutation, MAX_QUANTITY, mutationFrom, type Result } from '@afa/cart';
import type { ToolDefinition } from '@afa/registry';

const SKU = { type: 'string', pattern: '^[A-Z0-9-]{3,32}$', description: 'The product SKU' };

/**
 * The cart as tools for a model: one tool per mutation kind, in the shape of the registry's tool
 * catalog (chapter 2). A model's edit becomes a `CartMutation` and goes through the same outbox
 * as a click: optimistic, applied once, rolled back with a reason when the server refuses it.
 */
export const CART_TOOLS: readonly ToolDefinition[] = [
  {
    name: 'cart_add',
    description: `Adds units of one product to the visitor's cart. The cart holds at most ${MAX_QUANTITY} units of a product; the server may refuse the change, and the visitor sees why.`,
    inputSchema: {
      type: 'object',
      properties: { sku: SKU, quantity: { type: 'integer', minimum: 1, maximum: MAX_QUANTITY } },
      required: ['sku', 'quantity'],
      additionalProperties: false,
    },
  },
  {
    name: 'cart_set',
    description: `Sets how many units of one product already in the visitor's cart it holds; 0 removes the product. The server may refuse the change, and the visitor sees why.`,
    inputSchema: {
      type: 'object',
      properties: { sku: SKU, quantity: { type: 'integer', minimum: 0, maximum: MAX_QUANTITY } },
      required: ['sku', 'quantity'],
      additionalProperties: false,
    },
  },
];

/** The tool of each kind: a kind without its tool is a type error here. */
const TOOL_OF: Readonly<Record<CartMutation['kind'], string>> = {
  add: 'cart_add',
  set: 'cart_set',
};
// Its keys are the kinds of `TOOL_OF`'s own type, so the cast only names them.
const KINDS = new Map(
  Object.entries(TOOL_OF).map(([kind, name]) => [name, kind as CartMutation['kind']]),
);

/**
 * A model's tool call as a cart mutation. Its output is untrusted input: an unknown tool is
 * `UNKNOWN_TOOL`, and the input goes through `mutationFrom`, which drops keys it does not declare.
 */
export function toolCallToMutation(call: {
  readonly name: string;
  readonly input: unknown;
}): Result<
  CartMutation,
  { readonly code: 'UNKNOWN_TOOL' } | { readonly code: 'INVALID_MUTATION' }
> {
  const kind = KINDS.get(call.name);
  if (kind === undefined) return { ok: false, error: { code: 'UNKNOWN_TOOL' } };
  try {
    // Read the two fields once, guarded: a getter that throws is bad input, never an exception.
    const { sku, quantity } = call.input as { sku?: unknown; quantity?: unknown };
    return mutationFrom({ kind, sku, quantity });
  } catch {
    return { ok: false, error: { code: 'INVALID_MUTATION' } };
  }
}
