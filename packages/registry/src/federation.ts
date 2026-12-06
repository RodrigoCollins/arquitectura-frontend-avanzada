import {
  type AnyBlockDefinition,
  BlockDefinitionError,
  defineBlock,
  FALLBACK_TYPE,
} from './define-block';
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
import { blocksOf, isRecord, readField } from './untrusted';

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

/**
 * The host's own words for a refusal: a `Refused` or a `BlockDefinitionError` (both written by the
 * host from constants and the remote's type), never the message of anything else. `instanceof` is
 * guarded too: a thrown proxy can throw from its prototype trap.
 */
function refusalOf(error: unknown): string {
  try {
    if (error instanceof Refused) return error.message;
  } catch {
    // Not one of ours.
  }
  return 'its definitions could not be read';
}

/** Reads the fields a definition has, each once, into a plain object it owns. */
function fieldsOf(value: unknown, where: string): Record<string, unknown> {
  if (!isRecord(value)) throw new Refused(`${where} is not an object`);
  const fields: Record<string, unknown> = {};
  const keys = [
    ...['type', 'version', 'schema', 'description', 'summary', 'migrate', 'load', 'cache'],
    // Deprecated (ADR-0005), still read: a remote built against an older registry sends it.
    'component',
  ];
  for (const key of keys) {
    const field = readField(value, key);
    // Never the message: what a remote's getter throws may quote a token, and this goes to a log.
    if (!field.ok) throw new Refused(`reading ${where} threw`);
    fields[key] = field.value;
  }
  return fields;
}

/**
 * The host's own Standard Schema over the remote's: `validate` (and the JSON Schema converter the
 * tool export reads, when there is one) read once and frozen, so a remote that swaps its
 * `~standard` after admission validates nothing differently. `null` when it is not a Standard
 * Schema (v1).
 */
function schemaOf(schema: unknown): AnyBlockDefinition['schema'] | null {
  if (!isRecord(schema)) return null;
  const standard = readField(schema, '~standard');
  if (!standard.ok || !isRecord(standard.value)) return null;
  const props = standard.value;
  const [version, vendor, validate, jsonSchema] = [
    'version',
    'vendor',
    'validate',
    'jsonSchema',
  ].map((key) => readField(props, key));
  if (
    !version?.ok ||
    version.value !== 1 ||
    !validate?.ok ||
    typeof validate.value !== 'function'
  ) {
    return null;
  }
  const check = validate.value;
  const converter = jsonSchema?.ok && isRecord(jsonSchema.value) ? jsonSchema.value : null;
  const convert = (key: 'input' | 'output') => {
    const field = converter === null ? null : readField(converter, key);
    return field?.ok && typeof field.value === 'function' ? field.value : null;
  };
  const [toInput, toOutput] = [convert('input'), convert('output')];
  return {
    '~standard': Object.freeze({
      version: 1,
      vendor: vendor?.ok && typeof vendor.value === 'string' ? vendor.value : 'remote',
      validate: (value: unknown) => Reflect.apply(check, props, [value]),
      ...(toInput !== null && toOutput !== null
        ? {
            jsonSchema: Object.freeze({
              input: (options: unknown) => Reflect.apply(toInput, converter, [options]),
              output: (options: unknown) => Reflect.apply(toOutput, converter, [options]),
            }),
          }
        : {}),
    }),
  } as AnyBlockDefinition['schema'];
}

/** The most characters of a remote block's summary the host keeps: it reaches a model (MCP). */
export const MAX_SUMMARY_LENGTH = 200;

/**
 * A remote's summary, or its deprecated `component`, is the remote's code, run by the host when a
 * preview or a log reads it. The host calls it as a plain function (no `this`) and reads its
 * answer as text: a throw, or a summary's answer that is not a string, is an empty summary (a
 * component's answer is turned into text, as it always was), and a long one is cut at
 * `MAX_SUMMARY_LENGTH`. A `component` goes to `defineBlock` under its own name, so the
 * copy keeps it and `deprecatedFieldsOf` names it; it wins over a summary, which a registry of the
 * expand step derived from it. Anything that is not a function goes through as it came, and
 * `defineBlock` refuses it with INVALID_SUMMARY.
 */
function textOf(summary: unknown, component: unknown): Record<string, unknown> {
  const field = component !== undefined ? 'component' : 'summary';
  const written = component !== undefined ? component : summary;
  if (written === undefined) return {};
  if (typeof written !== 'function') return { [field]: written };
  const bounded = (props: unknown): string => {
    try {
      const text: unknown = Reflect.apply(written, undefined, [props]);
      // A component returned anything (it was typed `unknown`), and was always read as text.
      if (typeof text === 'string' || field === 'component') {
        return String(text).slice(0, MAX_SUMMARY_LENGTH);
      }
      return '';
    } catch {
      return '';
    }
  };
  return { [field]: bounded };
}

/**
 * A copy of one definition and of every version it migrates from, checked by `defineBlock` from
 * the oldest up: a remote block meets the rules of a local one, and the host keeps what it read.
 */
function copyOf(remote: string, value: unknown, where: string, depth = 0): AnyBlockDefinition {
  if (depth >= MAX_CHAIN)
    throw new Refused(`${where} migrates through more than ${MAX_CHAIN} versions`);
  const { type, version, schema, description, summary, component, migrate, load, cache } = fieldsOf(
    value,
    where,
  );
  if (typeof type !== 'string' || !type.startsWith(namespaceOf(remote))) {
    throw new Refused(
      `${where} has type ${JSON.stringify(type)}, outside its namespace ${remote}-*`,
    );
  }
  const standard = schemaOf(schema);
  if (standard === null) throw new Refused(`"${type}" has no Standard Schema (v1)`);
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
      schema: standard as never,
      description,
      ...textOf(summary, component),
      ...(from === undefined ? {} : { migrate: from as never }),
    });
  } catch (error) {
    // `defineBlock` writes its messages from constants and the type it was given.
    throw new Refused(
      error instanceof BlockDefinitionError ? error.message : 'is not a valid definition',
    );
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
    return { ok: false, error: `remote ${remote}: ${refusalOf(error)}` };
  }
}

/** JSON-shaped data: null, booleans, finite numbers, strings, arrays and plain objects of them. */
function isPlainData(value: unknown, depth = 0): boolean {
  if (depth > 64) return false;
  if (value === null || typeof value === 'string' || typeof value === 'boolean') return true;
  if (typeof value === 'number') return Number.isFinite(value);
  if (Array.isArray(value)) return value.every((item) => isPlainData(item, depth + 1));
  if (typeof value !== 'object') return false;
  const prototype = Object.getPrototypeOf(value);
  if (prototype !== Object.prototype && prototype !== null) return false;
  return Object.values(value).every((item) => isPlainData(item, depth + 1));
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
    // Another namespace overlaps when either holds the other; a local type, when it is inside this
    // one (`review` is not inside `reviews-*`).
    const inside =
      remotes
        .filter((other) => other.name !== name)
        .map((other) => namespaceOf(other.name))
        .find((other) => other.startsWith(namespace) || namespace.startsWith(other)) ??
      local.types.find((type) => type.startsWith(namespace));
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
    // A resolved block crosses a cache and the RSC boundary: a remote schema that transforms into
    // a Date or a class breaks that for this block only, not for the page.
    if (!isPlainData(result.value.props)) {
      const detail = 'its schema answered props that are not plain data';
      return fallback(raw, { kind: 'remote-unavailable', type, remote: route.name, detail });
    }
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
