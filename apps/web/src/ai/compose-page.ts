import { isDeepStrictEqual } from 'node:util';
import {
  type AgentRun,
  type Budget,
  type EvalObservation,
  type ModelPort,
  type Price,
  type Prompt,
  runAgent,
  type ToolOutcome,
  type ToolSpec,
} from '@afa/agent';
import {
  type AnyBlockDefinition,
  createDraft,
  type DraftPage,
  type GenerativeRejection,
  type Registry,
  toToolDefinitions,
} from '@afa/registry';
import type { Product } from '@afa/registry/blocks/product-grid';

const MAX_RESULTS = 8;
const MAX_QUERY = 64;
const MAX_FIELDS = 10;

/** The one tool that is not a block: it reads the catalog, and changes nothing. */
export const CATALOG_SEARCH: ToolSpec = {
  name: 'catalog_search',
  description: `Finds products whose name contains every word of the query. Returns at most ${MAX_RESULTS} products: id, name and price. Use the ids in a product grid.`,
  inputSchema: {
    type: 'object',
    properties: { query: { type: 'string', minLength: 1, maxLength: MAX_QUERY } },
    required: ['query'],
    additionalProperties: false,
  },
};

/** What the model is offered: every block of the registry, from its own schema, and the search. */
export function composeTools(registry: Registry<AnyBlockDefinition>) {
  const catalog = toToolDefinitions(registry);
  return { tools: [...catalog.tools, CATALOG_SEARCH], skipped: catalog.skipped };
}

/** A rejection as the model reads it: the reason and the field paths, never the input. */
function rejectionText(error: GenerativeRejection): string {
  if (error.kind !== 'rejected') return JSON.stringify({ rejected: error.kind });
  const { reason } = error;
  const issues =
    reason.kind === 'invalid-props' || reason.kind === 'migration-failed' ? reason.issues : [];
  const fields = issues.slice(0, MAX_FIELDS).map(({ path }) => path.map(String).join('.'));
  return JSON.stringify({ rejected: reason.kind, fields });
}

function searchCatalog(products: readonly Product[], input: unknown): ToolOutcome {
  const query =
    typeof input === 'object' && input !== null ? (input as { query?: unknown }).query : undefined;
  if (typeof query !== 'string' || query.trim() === '' || query.length > MAX_QUERY) {
    return { output: JSON.stringify({ error: 'query' }), isError: true };
  }
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const found = products
    .filter((product) => words.every((word) => product.name.toLowerCase().includes(word)))
    .slice(0, MAX_RESULTS)
    .map(({ id, name, priceCents, currency }) => ({
      id,
      name,
      price: `${(priceCents / 100).toFixed(2)} ${currency}`,
    }));
  return { output: JSON.stringify({ products: found }), isError: false };
}

export interface ComposeInput<D extends AnyBlockDefinition> {
  readonly registry: Registry<D>;
  readonly model: ModelPort;
  readonly prompt: Prompt;
  readonly request: string;
  readonly products: readonly Product[];
  readonly budget: Budget;
  readonly price: Price;
  readonly now: () => number;
  readonly onRejection?: (rejection: {
    readonly index: number;
    readonly error: GenerativeRejection;
  }) => void;
}

export interface Composed<D extends AnyBlockDefinition> {
  readonly run: AgentRun;
  /** A draft for the editor: blocks the registry accepted, and the audit of what it refused. */
  readonly draft: DraftPage<D>;
}

/**
 * Generative UI with the registry as the only way onto the page. The model is offered the block
 * tools and a catalog search; each block call goes through one draft (`createDraft`: the catalog,
 * the limits, the schema), and the model reads back what was admitted or which fields were
 * refused. Nothing here publishes: the draft goes to the editor, as `proposeBlock`'s block does.
 */
export async function composePageWithAgent<D extends AnyBlockDefinition>(
  input: ComposeInput<D>,
): Promise<Composed<D>> {
  const draft = createDraft(
    input.registry,
    input.onRejection ? { onRejection: input.onRejection } : {},
  );
  let position = 0;
  const run = await runAgent({
    model: input.model,
    prompt: input.prompt,
    request: input.request,
    tools: composeTools(input.registry).tools,
    budget: input.budget,
    price: input.price,
    now: input.now,
    async handle(call) {
      if (call.name === CATALOG_SEARCH.name) return searchCatalog(input.products, call.input);
      const admitted = await draft.admit(call);
      if (!admitted.ok) return { output: rejectionText(admitted.error), isError: true };
      position += 1;
      return {
        output: JSON.stringify({ admitted: admitted.value.type, position }),
        isError: false,
      };
    },
  });
  return { run, draft: draft.result() };
}

/** One eval case as the numbers `scoreEval` reads. */
export async function observe<D extends AnyBlockDefinition>(
  name: string,
  source: EvalObservation['source'],
  { run, draft }: Composed<D>,
  registry: Registry<D>,
): Promise<EvalObservation> {
  const offered = new Set(composeTools(registry).tools.map((tool) => tool.name));
  const calls = run.steps.flatMap((step) => step.toolCalls);
  const invented = calls.filter((call) => !offered.has(call.name));
  const blockCalls = calls.filter(
    (call) => call.name.startsWith('block_') || !offered.has(call.name),
  );
  // Each block against its own definition's schema, directly: a check that asked the registry
  // again would pass with the very bug it is meant to catch.
  let conforming = 0;
  for (const block of draft.page.blocks) {
    const definition = registry.definitions.find(
      ({ type, version }) => type === block.type && version === block.version,
    );
    const checked = definition && (await definition.schema['~standard'].validate(block.props));
    if (checked && checked.issues === undefined && isDeepStrictEqual(checked.value, block.props)) {
      conforming += 1;
    }
  }
  return {
    case: name,
    source,
    status: run.status,
    blockCalls: blockCalls.length,
    admitted: draft.page.blocks.length,
    invented: invented.length,
    inventedRejected: invented.filter((call) => call.isError).length,
    conforming,
    latencyMs: run.spent.elapsedMs,
    costMicroUsd: run.spent.costMicroUsd,
  };
}
