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
      readonly version: number;
      readonly stage: 'validate' | 'migrate';
      readonly message: string;
    };

/** What the renderer gets instead of a block it cannot trust. It keeps the raw input. */
export interface FallbackBlock {
  readonly type: typeof FALLBACK_TYPE;
  readonly reason: FallbackReason;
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

function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** Walks `migrate.from` back to the oldest version: [v1, v2, ..., latest]. */
function chainOf(latest: AnyBlockDefinition): readonly AnyBlockDefinition[] {
  const chain: AnyBlockDefinition[] = [];
  for (let current: AnyBlockDefinition | undefined = latest; current; ) {
    chain.unshift(current);
    current = current.migrate?.from;
  }
  return chain;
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
  const chains = new Map<string, readonly AnyBlockDefinition[]>();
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
    const { type, version } = raw;
    if (typeof type !== 'string') {
      return fallback(raw, { kind: 'malformed', detail: '"type" is not a string' });
    }
    if (typeof version !== 'number' || !Number.isInteger(version)) {
      return fallback(raw, { kind: 'malformed', detail: '"version" is not an integer' });
    }
    const chain = chains.get(type);
    if (chain === undefined) return fallback(raw, { kind: 'unknown-type', type });
    const start = chain.findIndex((definition) => definition.version === version);
    const stored = chain[start];
    if (stored === undefined) {
      const supported = chain.map((definition) => definition.version);
      return fallback(raw, { kind: 'unsupported-version', type, version, supported });
    }

    let current: Validation;
    try {
      current = await validate(stored.schema, raw['props']);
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
    for (const next of chain.slice(start + 1)) {
      const from = next.version - 1;
      let migrated: Validation;
      try {
        // `up` was type-checked against this exact pair of schemas in defineBlock; the
        // registry erases it to `(previous: never) => unknown`, so it is widened back here.
        const up = next.migrate?.up as ((previous: unknown) => unknown) | undefined;
        migrated = await validate(next.schema, up === undefined ? value : up(value));
      } catch (error) {
        return fallback(raw, {
          kind: 'threw',
          type,
          version: from,
          stage: 'migrate',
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

    const latest = chain[chain.length - 1] ?? stored;
    // The value has just passed the latest schema of this type: this is the one place where the
    // run-time check is turned into the static type the registry promises.
    const resolved = { type, version: latest.version, props: value } as ResolvedBlockOf<D>;
    return { ok: true, value: resolved, migratedFrom: stored === latest ? null : version };
  };

  const resolvePage = async (raw: unknown): Promise<Result<ResolvedPage<D>, PageError>> => {
    if (!isRecord(raw) || !Array.isArray(raw['blocks'])) {
      return { ok: false, error: { kind: 'malformed-page', detail: '"blocks" is not an array' } };
    }
    const results = await Promise.all(raw['blocks'].map((block: unknown) => resolveBlock(block)));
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
    versionsOf: (type: string) => (chains.get(type) ?? []).map((definition) => definition.version),
    resolveBlock,
    resolvePage,
  });
}
