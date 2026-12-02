import type { StandardSchemaV1 } from '@standard-schema/spec';
import { type AnyBlockDefinition, FALLBACK_TYPE } from './define-block';
import type { Result } from './result';
import type { ResolvedBlockOf } from './types';

/** One validation issue, flattened for logs: the path is a plain list of keys. */
export interface BlockIssue {
  readonly message: string;
  readonly path: readonly PropertyKey[];
}

/** Why a raw block fell back. Every branch is meant to be logged and counted. */
export type FallbackReason =
  | { readonly kind: 'malformed'; readonly detail: string }
  | { readonly kind: 'unknown-type'; readonly type: string }
  | {
      readonly kind: 'unsupported-version';
      readonly type: string;
      readonly version: number;
      readonly supported: readonly number[];
    }
  | {
      readonly kind: 'invalid-props';
      readonly type: string;
      readonly version: number;
      readonly issues: readonly BlockIssue[];
    }
  | {
      readonly kind: 'migration-failed';
      readonly type: string;
      readonly from: number;
      readonly to: number;
      readonly issues: readonly BlockIssue[];
    }
  | {
      readonly kind: 'threw';
      readonly type: string;
      /** The version the stage ran for: the one validated, or the one migrated FROM. */
      readonly version: number;
      /**
       * `read`: a getter or proxy trap of the input threw; `migrate`: an `up` threw; `load`: the
       * block's loader (or its cache tags) threw while the renderer loaded its data.
       */
      readonly stage: 'read' | 'validate' | 'migrate' | 'load';
      readonly message: string;
    };

/** What the renderer gets instead of a block it cannot trust. It keeps the raw input. */
export interface FallbackBlock {
  readonly type: typeof FALLBACK_TYPE;
  readonly reason: FallbackReason;
  /**
   * The block as stored, before validation or migration: the input `resolveBlock` received, or,
   * for a `load` fallback the renderer makes, the stored input of the block whose loader threw.
   * It may carry personal data: log the reason, not this.
   */
  readonly raw: unknown;
}

export type ResolveResult<D extends AnyBlockDefinition> =
  | {
      readonly ok: true;
      readonly value: ResolvedBlockOf<D>;
      /** The stored version when the block was migrated, `null` when it was already latest. */
      readonly migratedFrom: number | null;
    }
  | { readonly ok: false; readonly error: FallbackBlock };

export interface ResolvedPage<D extends AnyBlockDefinition> {
  /** In document order; a fallback keeps the position of the block it replaces. */
  readonly blocks: readonly (ResolvedBlockOf<D> | FallbackBlock)[];
  readonly fallbacks: readonly FallbackBlock[];
}

export interface PageError {
  readonly kind: 'malformed-page';
  readonly detail: string;
}

export interface RegistryOptions {
  /** Called once per fallback (log, metric, trace). Errors it throws are swallowed. */
  readonly onFallback?: (fallback: FallbackBlock) => void;
}

export interface Registry<D extends AnyBlockDefinition> {
  /** The latest definition of each block type, in registration order. */
  readonly definitions: readonly D[];
  readonly types: readonly D['type'][];
  has(type: string): type is D['type'];
  /** Every supported version of a type, oldest first (empty for an unknown type). */
  versionsOf(type: string): readonly number[];
  /** Validates, migrates to the latest version, or falls back. Never rejects. */
  resolveBlock(raw: unknown): Promise<ResolveResult<D>>;
  /** Resolves every block in parallel. Never rejects; fails only on a malformed page. */
  resolvePage(raw: unknown): Promise<Result<ResolvedPage<D>, PageError>>;
}

export class RegistryDefinitionError extends Error {
  override readonly name = 'RegistryDefinitionError';
  constructor(
    readonly code: 'DUPLICATE_TYPE',
    message: string,
  ) {
    super(`${code}: ${message}`);
  }
}

type Validation =
  | { readonly ok: true; readonly value: unknown }
  | { readonly ok: false; readonly issues: readonly BlockIssue[] };

function toIssues(issues: ReadonlyArray<StandardSchemaV1.Issue>): readonly BlockIssue[] {
  return issues.map((issue) => ({
    message: issue.message,
    path: (issue.path ?? []).map((segment) =>
      typeof segment === 'object' ? segment.key : segment,
    ),
  }));
}

/** `validate` may return a promise (async refinements); awaiting covers both cases. */
async function validate(schema: StandardSchemaV1, value: unknown): Promise<Validation> {
  const result = await schema['~standard'].validate(value);
  return result.issues === undefined
    ? { ok: true, value: result.value }
    : { ok: false, issues: toIssues(result.issues) };
}

/** A thrown value is untrusted input too: turning it into a string may throw again. */
function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return 'unprintable thrown value';
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  try {
    return typeof value === 'object' && value !== null && !Array.isArray(value);
  } catch {
    // `Array.isArray` throws on a revoked proxy: an object that cannot be read is not a block.
    return false;
  }
}

/**
 * Reads one field of untrusted input. A getter or a proxy trap may throw, so every read of
 * `raw` goes through here and a throw becomes data (the error is its message).
 */
function readField(record: Record<string, unknown>, key: string): Result<unknown, string> {
  try {
    return { ok: true, value: record[key] };
  } catch (error) {
    return { ok: false, error: messageOf(error) };
  }
}

/**
 * Copies the items of `raw.blocks` with a plain index loop: never `blocks.map`, which an own
 * property or a proxy could replace, and every read inside one `try`.
 */
function blocksOf(raw: unknown): Result<readonly unknown[], string> {
  const notAnArray = { ok: false, error: '"blocks" is not an array' } as const;
  if (!isRecord(raw)) return notAnArray;
  try {
    const blocks = raw['blocks'];
    if (!Array.isArray(blocks)) return notAnArray;
    const items: unknown[] = [];
    for (let index = 0; index < blocks.length; index++) items.push(blocks[index]);
    return { ok: true, value: items };
  } catch (error) {
    return { ok: false, error: `reading "blocks" threw: ${messageOf(error)}` };
  }
}

/** One step of a chain: the version it produces and the `up` that produces its input. */
interface MigrationStep {
  readonly definition: AnyBlockDefinition;
  readonly up: (previous: unknown) => unknown;
}

/**
 * Every version of one type. A step always carries its `up`, so a later version without a
 * migration cannot be represented and resolution has no pass-through branch to get wrong.
 */
interface VersionChain {
  /** [v1, v2, ..., latest]: the oldest, then the definition of each step. */
  readonly definitions: readonly AnyBlockDefinition[];
  /** `steps[i]` migrates `definitions[i]` into `definitions[i + 1]`. */
  readonly steps: readonly MigrationStep[];
}

/** Walks `migrate.from` back to the oldest version. */
function chainOf(latest: AnyBlockDefinition): VersionChain {
  const steps: MigrationStep[] = [];
  let oldest = latest;
  for (let migrate = oldest.migrate; migrate !== undefined; migrate = oldest.migrate) {
    // `up` was type-checked against this exact pair of schemas in defineBlock; the registry
    // erases it to `(previous: never) => unknown`, so it is widened back here, once.
    steps.unshift({ definition: oldest, up: migrate.up as (previous: unknown) => unknown });
    oldest = migrate.from;
  }
  return { definitions: [oldest, ...steps.map((step) => step.definition)], steps };
}

/**
 * Creates a registry from the LATEST definition of each block type. Older versions are reached
 * through each definition's `migrate.from` chain, so they are never registered on their own.
 */
export function createRegistry<const Ds extends readonly AnyBlockDefinition[]>(
  blocks: Ds,
  options: RegistryOptions = {},
): Registry<Ds[number]> {
  type D = Ds[number];
  const chains = new Map<string, VersionChain>();
  for (const block of blocks) {
    if (chains.has(block.type)) {
      throw new RegistryDefinitionError(
        'DUPLICATE_TYPE',
        `"${block.type}" is registered twice. Register only its latest version; older versions are reached through migrate.from.`,
      );
    }
    chains.set(block.type, chainOf(block));
  }

  const fallback = (raw: unknown, reason: FallbackReason): ResolveResult<D> => {
    const error: FallbackBlock = { type: FALLBACK_TYPE, reason, raw };
    try {
      options.onFallback?.(error);
    } catch {
      // Observability must never take a page down.
    }
    return { ok: false, error };
  };

  const resolveBlock = async (raw: unknown): Promise<ResolveResult<D>> => {
    if (!isRecord(raw)) return fallback(raw, { kind: 'malformed', detail: 'not an object' });
    const typeField = readField(raw, 'type');
    if (!typeField.ok) {
      const detail = `reading "type" threw: ${typeField.error}`;
      return fallback(raw, { kind: 'malformed', detail });
    }
    const type = typeField.value;
    if (typeof type !== 'string') {
      return fallback(raw, { kind: 'malformed', detail: '"type" is not a string' });
    }
    const versionField = readField(raw, 'version');
    if (!versionField.ok) {
      const detail = `reading "version" threw: ${versionField.error}`;
      return fallback(raw, { kind: 'malformed', detail });
    }
    const version = versionField.value;
    if (typeof version !== 'number' || !Number.isInteger(version)) {
      return fallback(raw, { kind: 'malformed', detail: '"version" is not an integer' });
    }
    const chain = chains.get(type);
    if (chain === undefined) return fallback(raw, { kind: 'unknown-type', type });
    const { definitions, steps } = chain;
    const start = definitions.findIndex((definition) => definition.version === version);
    const stored = definitions[start];
    if (stored === undefined) {
      const supported = definitions.map((definition) => definition.version);
      return fallback(raw, { kind: 'unsupported-version', type, version, supported });
    }

    const props = readField(raw, 'props');
    if (!props.ok) {
      return fallback(raw, { kind: 'threw', type, version, stage: 'read', message: props.error });
    }
    let current: Validation;
    try {
      current = await validate(stored.schema, props.value);
    } catch (error) {
      return fallback(raw, {
        kind: 'threw',
        type,
        version,
        stage: 'validate',
        message: messageOf(error),
      });
    }
    if (!current.ok)
      return fallback(raw, { kind: 'invalid-props', type, version, issues: current.issues });

    let value = current.value;
    for (const { definition: next, up } of steps.slice(start)) {
      const from = next.version - 1;
      // One `try` per stage, so a throw is reported where it happened: `up` belongs to the
      // migration from `from`, the schema to the validation of `next.version`.
      let input: unknown;
      try {
        input = up(value);
      } catch (error) {
        return fallback(raw, {
          kind: 'threw',
          type,
          version: from,
          stage: 'migrate',
          message: messageOf(error),
        });
      }
      let migrated: Validation;
      try {
        migrated = await validate(next.schema, input);
      } catch (error) {
        return fallback(raw, {
          kind: 'threw',
          type,
          version: next.version,
          stage: 'validate',
          message: messageOf(error),
        });
      }
      if (!migrated.ok) {
        return fallback(raw, {
          kind: 'migration-failed',
          type,
          from,
          to: next.version,
          issues: migrated.issues,
        });
      }
      value = migrated.value;
    }

    const latest = definitions[definitions.length - 1] ?? stored;
    // The value has just passed the latest schema of this type: this is the one place where the
    // run-time check is turned into the static type the registry promises.
    const resolved = { type, version: latest.version, props: value } as ResolvedBlockOf<D>;
    return { ok: true, value: resolved, migratedFrom: stored === latest ? null : version };
  };

  const resolvePage = async (raw: unknown): Promise<Result<ResolvedPage<D>, PageError>> => {
    const blocks = blocksOf(raw);
    if (!blocks.ok) return { ok: false, error: { kind: 'malformed-page', detail: blocks.error } };
    const results = await Promise.all(blocks.value.map((block) => resolveBlock(block)));
    const resolved = results.map((result) => (result.ok ? result.value : result.error));
    const fallbacks = results.flatMap((result) => (result.ok ? [] : [result.error]));
    return { ok: true, value: { blocks: resolved, fallbacks } };
  };

  const definitions: readonly D[] = Object.freeze([...blocks]);
  const types: readonly D['type'][] = Object.freeze(definitions.map((block) => block.type));

  return Object.freeze({
    definitions,
    types,
    has: (type: string): type is D['type'] => chains.has(type),
    versionsOf: (type: string) =>
      (chains.get(type)?.definitions ?? []).map((definition) => definition.version),
    resolveBlock,
    resolvePage,
  });
}
