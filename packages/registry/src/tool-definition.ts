import type { StandardJSONSchemaV1, StandardSchemaV1 } from '@standard-schema/spec';
import type { AnyBlockDefinition } from './define-block';
import type { HasDefinitions } from './types';

/** An LLM tool, in the shape MCP uses (`inputSchema`). Chapter 12 maps it to each provider. */
export interface ToolDefinition {
  readonly name: string;
  readonly description: string;
  readonly inputSchema: Readonly<Record<string, unknown>>;
}

export type ToolSkipReason =
  /** The schema library does not implement Standard JSON Schema (e.g. plain valibot). */
  | { readonly kind: 'no-json-schema' }
  /** The library implements it but cannot express this schema (e.g. a transform). */
  | { readonly kind: 'conversion-failed'; readonly message: string };

export interface ToolCatalog {
  readonly tools: readonly ToolDefinition[];
  /** Blocks the model will not be offered, and why. Log it: a silent skip hides a block. */
  readonly skipped: readonly { readonly type: string; readonly reason: ToolSkipReason }[];
}

export interface ToolOptions {
  readonly target?: StandardJSONSchemaV1.Target;
}

const TOOL_PREFIX = 'block_';

export function toolNameOf(type: string): string {
  return `${TOOL_PREFIX}${type}`;
}

/**
 * Narrows a Standard Schema to one that also implements Standard JSON Schema
 * (`~standard.jsonSchema`), without depending on any schema library.
 */
export function hasJsonSchema(
  schema: StandardSchemaV1,
): schema is StandardSchemaV1 & StandardJSONSchemaV1 {
  const standard: object = schema['~standard'];
  if (!('jsonSchema' in standard)) return false;
  const converter = standard.jsonSchema;
  return (
    typeof converter === 'object' &&
    converter !== null &&
    'input' in converter &&
    typeof converter.input === 'function'
  );
}

function toolOf(
  definition: AnyBlockDefinition,
  target: StandardJSONSchemaV1.Target,
): ToolDefinition | ToolSkipReason {
  const { schema } = definition;
  if (!hasJsonSchema(schema)) return { kind: 'no-json-schema' };
  try {
    // INPUT schema: the model writes what a stored document holds; resolveBlock validates it.
    const inputSchema = schema['~standard'].jsonSchema.input({ target });
    return {
      name: toolNameOf(definition.type),
      description:
        definition.description ??
        `Adds a "${definition.type}" block (version ${definition.version}).`,
      inputSchema,
    };
  } catch (error) {
    return {
      kind: 'conversion-failed',
      message: error instanceof Error ? error.message : String(error),
    };
  }
}

/**
 * Exports the latest version of every registered block as an LLM tool. The block schema IS the
 * tool schema, so the catalog an agent sees cannot drift from what the renderer accepts.
 */
export function toToolDefinitions(
  registry: HasDefinitions,
  options: ToolOptions = {},
): ToolCatalog {
  const target = options.target ?? 'draft-2020-12';
  const tools: ToolDefinition[] = [];
  const skipped: { type: string; reason: ToolSkipReason }[] = [];
  for (const definition of registry.definitions) {
    const tool = toolOf(definition, target);
    if ('name' in tool) tools.push(tool);
    else skipped.push({ type: definition.type, reason: tool });
  }
  return { tools, skipped };
}

/**
 * Turns a tool call back into a raw block document for `resolveBlock`. The input is model
 * output, so it stays `unknown`: it is trusted only after the registry has validated it.
 */
export function toolCallToBlock(
  registry: HasDefinitions,
  call: { readonly name: string; readonly input: unknown },
): { readonly type: string; readonly version: number; readonly props: unknown } | null {
  const definition = registry.definitions.find(
    (candidate) => toolNameOf(candidate.type) === call.name,
  );
  return definition === undefined
    ? null
    : { type: definition.type, version: definition.version, props: call.input };
}
