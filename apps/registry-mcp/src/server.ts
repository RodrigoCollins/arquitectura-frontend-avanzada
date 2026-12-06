import {
  type AnyBlockDefinition,
  admitToolCall,
  GENERATIVE_LIMITS,
  type GenerativeRejection,
  type Registry,
  toToolDefinitions,
} from '@afa/registry';
import {
  RESOURCE_MIME_TYPE,
  registerAppResource,
  registerAppTool,
} from '@modelcontextprotocol/ext-apps/server';
import { McpServer, type StandardSchemaWithJSON } from '@modelcontextprotocol/server';
import { PREVIEW_URI, previewHtml } from './view';

export { PREVIEW_URI } from './view';
export const CATALOG_URI = 'registry://catalog';

/**
 * A schema the SDK announces and does not enforce: the block's own JSON Schema goes to the host
 * as the tool's `inputSchema`, and the arguments reach the handler untouched, where the registry
 * is the one gate (catalog, limits, schema). Two validators would answer the same input twice,
 * with two vocabularies of errors.
 */
function announced(
  jsonSchema: Readonly<Record<string, unknown>>,
): StandardSchemaWithJSON<unknown, unknown> {
  return {
    '~standard': {
      version: 1,
      vendor: 'afa-registry',
      validate: (value: unknown) => ({ value }),
      jsonSchema: { input: () => ({ ...jsonSchema }), output: () => ({ ...jsonSchema }) },
    },
  };
}

/** A rejection as the host and its model read it: the reason and the field paths, no input. */
function rejectionOf(error: GenerativeRejection) {
  const reason = error.kind === 'rejected' ? error.reason : null;
  const issues =
    reason?.kind === 'invalid-props' || reason?.kind === 'migration-failed' ? reason.issues : [];
  const fields = issues.slice(0, 10).map(({ path }) => path.map(String).join('.'));
  return {
    isError: true,
    content: [
      {
        type: 'text' as const,
        text: JSON.stringify({ rejected: reason?.kind ?? error.kind, fields }),
      },
    ],
  };
}

/**
 * The block registry as an MCP server, for any host: a desktop assistant, an IDE, another team's
 * agent. The catalog is a resource; each block is a tool whose schema is the block's own
 * (`toToolDefinitions`, the same export an LLM gets in chapter 2); a call is admitted through the
 * registry; and the preview is an MCP App that shows each admitted block. It writes nothing:
 * the result is a validated block for the caller to propose, not a published page.
 */
export function createRegistryServer<D extends AnyBlockDefinition>(
  registry: Registry<D>,
): McpServer {
  const server = new McpServer(
    { name: 'afa-registry', version: '0.1.0' },
    { maxToolInputElements: GENERATIVE_LIMITS.maxValues },
  );
  const catalog = toToolDefinitions(registry);

  server.registerResource(
    'Block catalog',
    CATALOG_URI,
    {
      description: 'Every block type of the registry, its versions and its tool.',
      mimeType: 'application/json',
    },
    async () => ({
      contents: [
        {
          uri: CATALOG_URI,
          mimeType: 'application/json',
          text: JSON.stringify({
            blocks: registry.definitions.map((definition) => ({
              type: definition.type,
              version: definition.version,
              versions: registry.versionsOf(definition.type),
              description: definition.description ?? null,
              tool:
                catalog.tools.find((tool) => tool.name === `block_${definition.type}`)?.name ??
                null,
            })),
            skipped: catalog.skipped,
          }),
        },
      ],
    }),
  );

  registerAppResource(
    server,
    'Block preview',
    PREVIEW_URI,
    { description: 'Shows each block the registry admitted.' },
    async () => ({
      contents: [{ uri: PREVIEW_URI, mimeType: RESOURCE_MIME_TYPE, text: previewHtml() }],
    }),
  );

  for (const tool of catalog.tools) {
    registerAppTool(
      server,
      tool.name,
      {
        description: tool.description,
        inputSchema: announced(tool.inputSchema),
        _meta: { ui: { resourceUri: PREVIEW_URI } },
      },
      async (args: unknown) => {
        const admitted = await admitToolCall(registry, { name: tool.name, input: args });
        if (!admitted.ok) return rejectionOf(admitted.error);
        const block = admitted.value;
        const definition = registry.definitions.find(({ type }) => type === block.type);
        // The props were just admitted by this definition's schema: they are its summary's input.
        // A summary that throws or answers nothing shows the block's type instead.
        let summary = block.type;
        try {
          summary = definition?.summary?.(block.props as never) || block.type;
        } catch {
          // The preview is a side channel: a broken summary never fails the tool call.
        }
        const structuredContent = { block, tag: `${block.type}@${block.version}`, summary };
        return {
          content: [{ type: 'text' as const, text: JSON.stringify(structuredContent) }],
          structuredContent,
        };
      },
    );
  }
  return server;
}
