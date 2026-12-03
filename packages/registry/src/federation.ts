import { type AnyBlockDefinition, defineBlock, FALLBACK_TYPE } from './define-block';
import {
  createRegistry,
  type FallbackBlock,
  type PageError,
  type Registry,
  RegistryDefinitionError,
  type RegistryOptions,
} from './registry';
import type { Result } from './result';
import type { ResolvedBlockOf } from './types';
import { blocksOf, isRecord, messageOf, readField } from './untrusted';

/** At most this many block types per remote: a remote is a team's blocks, not a catalog. */
export const MAX_REMOTE_BLOCKS = 32;
/** At most this many versions in one chain: the copy walks `migrate.from` this far, no further. */
const MAX_CHAIN = 64;

const REMOTE_NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;

/** A remote owns every block type that starts with its name and a hyphen: `reviews-*`. */
const namespaceOf = (remote: string): string => `${remote}-`;

/** What the host knows about one remote after trying to load it. */
export type RemoteState =
  | { readonly status: 'ready'; readonly definitions: readonly AnyBlockDefinition[] }
  | { readonly status: 'unavailable'; readonly detail: string };

export interface RemoteRegistration {
  readonly name: string;
  readonly state: RemoteState;
}

/** A block a remote resolved: its latest version, validated by the remote's schema. */
export interface RemoteBlock {
  readonly remote: string;
  readonly type: string;
  readonly version: number;
  readonly props: unknown;
}

export type FederatedResult<D extends AnyBlockDefinition> =
  | {
      readonly ok: true;
      readonly value: ResolvedBlockOf<D> | RemoteBlock;
      readonly migratedFrom: number | null;
    }
  | { readonly ok: false; readonly error: FallbackBlock };

export interface FederatedPage<D extends AnyBlockDefinition> {
  readonly blocks: readonly (ResolvedBlockOf<D> | RemoteBlock | FallbackBlock)[];
  readonly fallbacks: readonly FallbackBlock[];
}

export interface FederatedRegistry<D extends AnyBlockDefinition> {
  /** The remote whose namespace holds `type`, or `null` for a type the host owns. */
  remoteOf(type: string): string | null;
  /** The local registry, or the remote that owns the type, or a fallback. Never rejects. */
  resolveBlock(raw: unknown): Promise<FederatedResult<D>>;
  resolvePage(raw: unknown): Promise<Result<FederatedPage<D>, PageError>>;
}

export function isRemoteBlock(block: { readonly type: string }): block is RemoteBlock {
  return 'remote' in block;
}

class Refused extends Error {}

/** Reads the fields a definition has, each once, into a plain object it owns. */
function fieldsOf(value: unknown, where: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Refused(`${where} is not an object`);
  const fields: Record<string, unknown> = {};
  for (const key of ['type', 'version', 'schema', 'description', 'migrate', 'load', 'cache']) {
    const field = readField(value, key);
    if (!field.ok) throw new Refused(`reading ${where} threw: ${field.error}`);
    fields[key] = field.value;
  }
  return fields;
}

function isStandardSchema(schema: unknown): boolean {
  if (!isRecord(schema)) return false;
  const standard = readField(schema, '~standard');
  if (!standard.ok || !isRecord(standard.value)) return false;
  const validate = readField(standard.value, 'validate');
  const version = readField(standard.value, 'version');
  return validate.ok && typeof validate.value === 'function' && version.ok && version.value === 1;
}

/**
 * A copy of one definition and of every version it migrates from, checked by `defineBlock` from
 * the oldest up: a remote block meets the rules of a local one, and the host keeps what it read.
 */
function copyOf(remote: string, value: unknown, where: string, depth = 0): AnyBlockDefinition {
  if (depth >= MAX_CHAIN)
    throw new Refused(`${where} migrates through more than ${MAX_CHAIN} versions`);
  const { type, version, schema, description, migrate, load, cache } = fieldsOf(value, where);
  if (typeof type !== 'string' || !type.startsWith(namespaceOf(remote))) {
    throw new Refused(
      `${where} has type ${JSON.stringify(type)}, outside its namespace ${remote}-*`,
    );
  }
  if (!isStandardSchema(schema)) throw new Refused(`"${type}" has no Standard Schema (v1)`);
  if (typeof description !== 'string' || description.trim() === '') {
    throw new Refused(`"${type}" has no description: the model reads it as the tool description`);
  }
  if (load !== undefined || cache !== undefined) {
    throw new Refused(`"${type}" declares a loader: a remote block renders from its props only`);
  }
  let from: { readonly from: AnyBlockDefinition; readonly up: unknown } | undefined;
  if (migrate !== undefined) {
    if (!isRecord(migrate)) throw new Refused(`"${type}" has a migrate that is not an object`);
    const previous = readField(migrate, 'from');
    const up = readField(migrate, 'up');
    if (!previous.ok || !up.ok) throw new Refused(`reading the migrate of "${type}" threw`);
    from = {
      from: copyOf(remote, previous.value, `"${type}" v${String(version)}'s from`, depth + 1),
      up: up.value,
    };
  }
  try {
    // `defineBlock` runs the checks of a local definition on the copy: type, version, migration.
    return defineBlock({
      type,
      version: version as number,
      schema: schema as never,
      description,
      ...(from === undefined ? {} : { migrate: from as never }),
    });
  } catch (error) {
    throw new Refused(messageOf(error));
  }
}

/**
 * The block definitions a remote's module exports, if the host can trust their shape: an array
 * `blocks` of at most `MAX_REMOTE_BLOCKS` definitions, each in the remote's namespace, with a
 * Standard Schema, a description for the model and no loader, none of a type the host has. Each
 * is copied field by field, so a remote cannot change what was admitted. It never throws.
 *
 * Admission checks shape, not intent: the schemas and migrations are the remote's code, and the
 * host runs them. A remote is trusted code from another deployment, not a sandboxed plugin.
 */
export function admitRemoteBlocks(
  remote: string,
  exported: unknown,
  taken: readonly string[],
): Result<readonly AnyBlockDefinition[], string> {
  try {
    const field = isRecord(exported) ? readField(exported, 'blocks') : null;
    const blocks = field?.ok ? field.value : undefined;
    if (!Array.isArray(blocks) || blocks.length === 0) {
      throw new Refused('exports no blocks: expected a non-empty array');
    }
    // The length is read once and checked before any item: a proxy cannot keep the loop going.
    const length: number = blocks.length;
    if (length > MAX_REMOTE_BLOCKS) {
      throw new Refused(`exports ${length} blocks; the most is ${MAX_REMOTE_BLOCKS}`);
    }
    const definitions: AnyBlockDefinition[] = [];
    // By index, never `for…of` or `forEach`: the remote's array may carry its own iterator.
    for (let index = 0; index < length; index += 1) {
      const copy = copyOf(remote, blocks[index], `block ${index}`);
      if (definitions.some(({ type }) => type === copy.type)) {
        throw new Refused(`exports "${copy.type}" twice`);
      }
      if (taken.includes(copy.type)) throw new Refused(`"${copy.type}" is a type the host has`);
      definitions.push(copy);
    }
    return { ok: true, value: Object.freeze(definitions) };
  } catch (error) {
    return { ok: false, error: `remote ${remote} ${messageOf(error)}` };
  }
}

/** The type of untrusted input, read once, or `null` when it has none to route by. */
function typeOf(raw: unknown): string | null {
  if (!isRecord(raw)) return null;
  const type = readField(raw, 'type');
  return type.ok && typeof type.value === 'string' ? type.value : null;
}

/**
 * The host's registry with the namespaces of its remotes: a type in `reviews-*` resolves through
 * the reviews remote's own registry, any other through `local`. A namespace whose remote did not
 * load falls back as `remote-unavailable`, reported through `onFallback` like every other reason.
 * Throws a `RegistryDefinitionError` at composition when two namespaces overlap, or when a local
 * type is inside a namespace.
 */
export function federateRegistry<D extends AnyBlockDefinition>(
  local: Registry<D>,
  remotes: readonly RemoteRegistration[],
  options: RegistryOptions = {},
): FederatedRegistry<D> {
  const routes = remotes.map(({ name, state }) => {
    if (!REMOTE_NAME.test(name)) {
      throw new RegistryDefinitionError(
        'INVALID_REMOTE',
        `"${name}" is not a kebab-case remote name.`,
      );
    }
    if (remotes.filter((other) => other.name === name).length > 1) {
      throw new RegistryDefinitionError('DUPLICATE_REMOTE', `"${name}" is registered twice.`);
    }
    const namespace = namespaceOf(name);
    const inside = [
      ...remotes.filter((other) => other.name !== name).map((other) => namespaceOf(other.name)),
      ...local.types,
    ].find((other) => other.startsWith(namespace) || namespace.startsWith(other));
    if (inside !== undefined) {
      throw new RegistryDefinitionError(
        'NAMESPACE_TAKEN',
        `"${namespace}*" of remote ${name} overlaps "${inside}": a type must have one owner.`,
      );
    }
    const registry = state.status === 'ready' ? createRegistry(state.definitions, options) : null;
    return { name, namespace, state, registry };
  });

  const routeOf = (type: string | null) =>
    type === null ? undefined : routes.find(({ namespace }) => type.startsWith(namespace));

  const fallback = (raw: unknown, reason: FallbackBlock['reason']): FederatedResult<D> => {
    const error: FallbackBlock = { type: FALLBACK_TYPE, reason, raw };
    try {
      options.onFallback?.(error);
    } catch {
      // Observability must never take a page down.
    }
    return { ok: false, error };
  };

  const resolveBlock = async (raw: unknown): Promise<FederatedResult<D>> => {
    const type = typeOf(raw);
    const route = routeOf(type);
    // The remote registry reads the input again: if a getter answers another type there, the
    // block is unknown to that registry and falls back. It never reaches another owner.
    if (route === undefined || type === null) return local.resolveBlock(raw);
    if (route.registry === null) {
      const detail = route.state.status === 'unavailable' ? route.state.detail : 'not loaded';
      return fallback(raw, { kind: 'remote-unavailable', type, remote: route.name, detail });
    }
    const result = await route.registry.resolveBlock(raw);
    if (!result.ok) return result;
    const value: RemoteBlock = Object.freeze({ remote: route.name, ...result.value });
    return { ok: true, value, migratedFrom: result.migratedFrom };
  };

  const resolvePage = async (raw: unknown): Promise<Result<FederatedPage<D>, PageError>> => {
    const blocks = blocksOf(raw);
    if (!blocks.ok) return { ok: false, error: { kind: 'malformed-page', detail: blocks.error } };
    const results = await Promise.all(blocks.value.map((block) => resolveBlock(block)));
    const resolved = results.map((result) => (result.ok ? result.value : result.error));
    const fallbacks = results.flatMap((result) => (result.ok ? [] : [result.error]));
    return { ok: true, value: { blocks: resolved, fallbacks } };
  };

  return Object.freeze({
    remoteOf: (type: string) => routeOf(type)?.name ?? null,
    resolveBlock,
    resolvePage,
  });
}
