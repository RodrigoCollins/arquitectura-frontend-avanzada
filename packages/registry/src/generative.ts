import type { AnyBlockDefinition } from './define-block';
import type { FallbackReason, Registry } from './registry';
import type { Result } from './result';
import { toolCallToBlock } from './tool-definition';
import type { ResolvedBlockOf } from './types';
import { isRecord, readField } from './untrusted';

/**
 * How much of a model's output the registry reads. A page is a few blocks of short text; a model
 * that writes more is wrong or being steered, and every limit is checked while copying, so an
 * oversized input is refused before anything walks all of it.
 */
export const GENERATIVE_LIMITS = {
  /** Blocks admitted into one page; later calls are rejected as `too-many-blocks`. */
  maxBlocks: 12,
  /** Tool calls read from one turn at all: past it the stream is not read any further. */
  maxCalls: 32,
  /** Characters of one call's input in its JSON form (keys, strings, numbers, punctuation). */
  maxChars: 8192,
  /** Nesting of objects and arrays in one call's input. */
  maxDepth: 8,
  /** Values (objects, arrays and scalars) in one call's input. */
  maxValues: 512,
} as const;

export type GenerativeLimits = { readonly [K in keyof typeof GENERATIVE_LIMITS]: number };

/** Why a tool call did not become a block. It never carries the input: log it as it is. */
export type GenerativeRejection =
  /** The name is not a tool of the catalog; `tool` is the name in a safe form, for the audit. */
  | { readonly kind: 'unknown-tool'; readonly tool: string }
  | {
      readonly kind: 'oversized';
      readonly limit: 'chars' | 'depth' | 'values';
      readonly max: number;
    }
  /** Not JSON-shaped data: a function, a class instance, a getter that throws. */
  | { readonly kind: 'not-data'; readonly detail: string }
  | { readonly kind: 'too-many-blocks'; readonly max: number }
  /** The draft read `maxCalls` calls already: a model that keeps calling is not read any more. */
  | { readonly kind: 'too-many-calls'; readonly max: number }
  /** The registry refused the props: the fallback's reason, without the raw input. */
  | { readonly kind: 'rejected'; readonly reason: FallbackReason };

export interface ToolCall {
  readonly name: string;
  readonly input: unknown;
}

type Oversized = Extract<GenerativeRejection, { kind: 'oversized' }>;
type NotData = Extract<GenerativeRejection, { kind: 'not-data' }>;

class Refused extends Error {
  constructor(readonly rejection: Oversized | NotData) {
    super(rejection.kind);
  }
}

/**
 * Copies model output into fresh plain data, reading every value exactly once and checking the
 * limits as it goes. The copy is what the schema validates: a proxy or a getter cannot pass the
 * check with one value and hand the renderer another.
 */
export function copyModelInput(
  value: unknown,
  limits: GenerativeLimits = GENERATIVE_LIMITS,
): Result<unknown, Oversized | NotData> {
  const budget = { chars: 0, values: 0 };
  const charge = (chars: number, values = 1) => {
    budget.chars += chars;
    budget.values += values;
    // `!(a <= b)`, not `a > b`: a NaN that slipped in refuses instead of passing every check.
    if (!(budget.chars <= limits.maxChars)) {
      throw new Refused({ kind: 'oversized', limit: 'chars', max: limits.maxChars });
    }
    if (!(budget.values <= limits.maxValues)) {
      throw new Refused({ kind: 'oversized', limit: 'values', max: limits.maxValues });
    }
  };
  const copy = (current: unknown, depth: number): unknown => {
    if (current === null) {
      charge(4);
      return null;
    }
    switch (typeof current) {
      case 'string':
        // The length first, so a huge string is refused before it is escaped; then its JSON
        // form, where a control character or a quote costs more than one character.
        charge(current.length + 2, 0);
        charge(JSON.stringify(current).length - current.length - 2);
        return current;
      case 'boolean':
        charge(current ? 4 : 5);
        return current;
      case 'number':
        if (!Number.isFinite(current)) throw notData('a number JSON cannot carry');
        charge(String(current).length);
        return current;
      case 'object':
        break;
      default:
        throw notData(`a ${typeof current}`);
    }
    if (depth >= limits.maxDepth) {
      throw new Refused({ kind: 'oversized', limit: 'depth', max: limits.maxDepth });
    }
    if (Array.isArray(current)) {
      // The length is read once and charged before any item: a proxy cannot keep the loop going.
      const length: unknown = current.length;
      if (typeof length !== 'number' || !Number.isSafeInteger(length) || length < 0) {
        throw notData('an array whose length is not a count');
      }
      charge(2 + Math.max(0, length - 1));
      if (length > limits.maxValues) {
        throw new Refused({ kind: 'oversized', limit: 'values', max: limits.maxValues });
      }
      const items: unknown[] = [];
      for (let index = 0; index < length; index += 1) {
        if (!Object.hasOwn(current, index)) throw notData('a sparse array');
        items.push(copy(current[index], depth + 1));
      }
      return items;
    }
    const prototype: unknown = Object.getPrototypeOf(current);
    if (prototype !== Object.prototype && prototype !== null) throw notData('a class instance');
    const keys = Object.keys(current);
    charge(2 + Math.max(0, keys.length - 1));
    const entries: [string, unknown][] = [];
    for (const key of keys) {
      charge(key.length + 3);
      entries.push([key, copy((current as Record<string, unknown>)[key], depth + 1)]);
    }
    // `fromEntries` defines own properties: a "__proto__" key stays a key, never a prototype.
    return Object.fromEntries(entries);
  };
  try {
    return { ok: true, value: copy(value, 0) };
  } catch (error) {
    if (error instanceof Refused) return { ok: false, error: error.rejection };
    // A getter or a proxy trap threw (or a revoked proxy was touched): unreadable is not data.
    return { ok: false, error: { kind: 'not-data', detail: 'reading the input threw' } };
  }
}

function notData(detail: string): Refused {
  return new Refused({ kind: 'not-data', detail });
}

/** The tool name as the audit may log it: the catalog's alphabet only, at most 64 characters. */
function safeName(name: string): string {
  return name.slice(0, 64).replace(/[^a-zA-Z0-9_-]/g, '_');
}

/** The reason a block fell back, without its stored input (`raw` is the model's output). */
type Admitted<D extends AnyBlockDefinition> = Result<ResolvedBlockOf<D>, GenerativeRejection>;

/**
 * One model tool call through the registry: the catalog (`toolCallToBlock`), the limits
 * (`copyModelInput`) and the block's schema (`resolveBlock`). Never throws or rejects.
 */
export async function admitToolCall<D extends AnyBlockDefinition>(
  registry: Registry<D>,
  call: unknown,
  limits: GenerativeLimits = GENERATIVE_LIMITS,
): Promise<Admitted<D>> {
  if (!isRecord(call)) return { ok: false, error: { kind: 'not-data', detail: 'not a tool call' } };
  const name = readField(call, 'name');
  const input = readField(call, 'input');
  if (!name.ok || !input.ok) {
    return { ok: false, error: { kind: 'not-data', detail: 'reading the tool call threw' } };
  }
  if (typeof name.value !== 'string') {
    return { ok: false, error: { kind: 'not-data', detail: 'a tool name that is not a string' } };
  }
  const block = toolCallToBlock(registry, { name: name.value, input: null });
  if (block === null)
    return { ok: false, error: { kind: 'unknown-tool', tool: safeName(name.value) } };
  const props = copyModelInput(input.value, limits);
  if (!props.ok) return props;
  const resolved = await registry.resolveBlock({ ...block, props: props.value });
  return resolved.ok
    ? { ok: true, value: resolved.value }
    : { ok: false, error: { kind: 'rejected', reason: resolved.error.reason } };
}

export type AdmittedCall<D extends AnyBlockDefinition> = { readonly index: number } & Admitted<D>;

export interface ComposeOptions {
  readonly limits?: GenerativeLimits;
  /** Called once per rejection (log, metric, trace). Errors it throws are swallowed. */
  readonly onRejection?: (rejection: {
    readonly index: number;
    readonly error: GenerativeRejection;
  }) => void;
}

export interface DraftPage<D extends AnyBlockDefinition> {
  /** A page the content source can store as a draft: only blocks the registry accepted. */
  readonly page: { readonly blocks: readonly ResolvedBlockOf<D>[] };
  /** Every call that did not become a block, by its position among the calls. */
  readonly rejections: readonly { readonly index: number; readonly error: GenerativeRejection }[];
}

export interface Draft<D extends AnyBlockDefinition> {
  /** Admits one call into the page, or rejects it. Never throws or rejects. */
  admit(call: unknown): Promise<Admitted<D>>;
  /** The page so far, in the order the calls were made, and the audit. */
  result(): DraftPage<D>;
}

/**
 * A page a model fills one tool call at a time, across the turns of an agent loop. The limits
 * hold for the whole draft, not for one turn: a model that splits its calls over many turns gets
 * no more blocks. Calls made at once are admitted one at a time, in the order they were made, so
 * they cannot pass `maxBlocks` together and the page keeps the order of the calls.
 */
export function createDraft<D extends AnyBlockDefinition>(
  registry: Registry<D>,
  options: ComposeOptions = {},
): Draft<D> {
  const limits = options.limits ?? GENERATIVE_LIMITS;
  const blocks: { readonly index: number; readonly block: ResolvedBlockOf<D> }[] = [];
  const rejections: { readonly index: number; readonly error: GenerativeRejection }[] = [];
  let calls = 0;
  // Admissions run one after another, in the order of the calls: whether a call fits is decided
  // when the ones before it have been decided, so a call the registry refuses never holds a slot.
  let queue: Promise<unknown> = Promise.resolve();
  const reject = (index: number, error: GenerativeRejection): Admitted<D> => {
    const rejection = { index, error };
    rejections.push(rejection);
    try {
      options.onRejection?.(rejection);
    } catch {
      // The audit is a side channel: a failing logger never changes the page.
    }
    return { ok: false, error };
  };
  const decide = async (index: number, call: unknown): Promise<Admitted<D>> => {
    if (index >= limits.maxCalls) {
      return reject(index, { kind: 'too-many-calls', max: limits.maxCalls });
    }
    if (blocks.length >= limits.maxBlocks) {
      return reject(index, { kind: 'too-many-blocks', max: limits.maxBlocks });
    }
    const result = await admitToolCall(registry, call, limits);
    if (!result.ok) return reject(index, result.error);
    blocks.push({ index, block: result.value });
    return result;
  };
  return {
    admit(call) {
      const index = calls;
      calls += 1;
      const decided = queue.then(() => decide(index, call));
      queue = decided;
      return decided;
    },
    result() {
      const ordered = [...blocks].sort((a, b) => a.index - b.index);
      return {
        page: { blocks: ordered.map(({ block }) => block) },
        rejections: [...rejections].sort((a, b) => a.index - b.index),
      };
    },
  };
}

/**
 * A model turn admitted block by block, in the order the model wrote it. Each block is yielded as
 * soon as the registry accepts it, so a renderer can stream it while the model is still writing.
 * At most `maxBlocks` are admitted, and at most `maxCalls` calls are read at all: past it the
 * stream is not read any further.
 */
export async function* admitToolCalls<D extends AnyBlockDefinition>(
  registry: Registry<D>,
  calls: Iterable<unknown> | AsyncIterable<unknown>,
  options: ComposeOptions = {},
): AsyncGenerator<AdmittedCall<D>, void, undefined> {
  const maxCalls = (options.limits ?? GENERATIVE_LIMITS).maxCalls;
  const draft = createDraft(registry, options);
  let index = 0;
  for await (const call of calls) {
    if (index >= maxCalls) return;
    yield { index, ...(await draft.admit(call)) };
    index += 1;
  }
}

/** A model turn as a draft page and its audit. Nothing here publishes: an editor does. */
export async function composePage<D extends AnyBlockDefinition>(
  registry: Registry<D>,
  calls: Iterable<unknown> | AsyncIterable<unknown>,
  options: ComposeOptions = {},
): Promise<DraftPage<D>> {
  const draft = createDraft(registry, options);
  const maxCalls = (options.limits ?? GENERATIVE_LIMITS).maxCalls;
  let index = 0;
  for await (const call of calls) {
    if (index >= maxCalls) break;
    await draft.admit(call);
    index += 1;
  }
  return draft.result();
}
