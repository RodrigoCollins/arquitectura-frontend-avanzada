/**
 * The redaction contract: the only attributes a span, an event or a link may carry, each with the
 * shape of its value. A key off this list cannot be written (a type error) and is dropped at run
 * time; a string value matches a pattern with no spaces and no `@`, so free text, a message or an
 * email has nowhere to go. Telemetry records what happened, never who it happened to: no user id,
 * no cart id, no client id (a cart id is a bearer capability), no input.
 */
const PATTERNS = {
  /** A camelCase identifier: a server function. */
  name: /^[a-z][A-Za-z0-9]{0,63}$/,
  /** A kebab-, dot- or snake-case identifier: a policy, a block type, a remote, a provider. */
  slug: /^[a-z0-9][a-z0-9._-]{0,63}$/,
  /** `ok`, or a CONSTANT_CASE code of a contract. */
  code: /^(?:ok|[A-Z][A-Z0-9_]{0,63})$/,
  /** An error class (`TypeError`) or a code: what `error.type` holds. */
  type: /^[A-Za-z_$][\w$.]{0,63}$/,
  /** An opaque id the server made (an error id): letters, digits and dashes. */
  id: /^[A-Za-z0-9-]{1,64}$/,
  /** A model id as a provider writes it: `vendor.model-v1:0`, `org/model`. */
  model: /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,127}$/,
  /** A route pattern of the app, never a URL with its query. */
  route: /^\/[a-z0-9/[\]._-]{0,63}$/,
} as const;

type Kind = keyof typeof PATTERNS | 'count';

export const ATTRIBUTES = {
  // The page builder (chapters 3 to 11).
  'afa.route': 'route',
  'afa.fn': 'name',
  'afa.policy': 'slug',
  'afa.stage': 'slug',
  'afa.outcome': 'code',
  'afa.error_id': 'id',
  'afa.block.type': 'slug',
  'afa.block.reason': 'slug',
  'afa.plugin': 'slug',
  'afa.remote': 'slug',
  'afa.sync.batch': 'count',
  'afa.sync.pending': 'count',
  'afa.sync.failures': 'count',
  // OpenTelemetry semantic conventions: `error.type` is stable; `gen_ai.*` is in development.
  'error.type': 'type',
  'gen_ai.operation.name': 'slug',
  'gen_ai.provider.name': 'slug',
  'gen_ai.request.model': 'model',
  'gen_ai.response.model': 'model',
  'gen_ai.usage.input_tokens': 'count',
  'gen_ai.usage.output_tokens': 'count',
  // No convention names a cost: the app's own key, in millionths of the currency unit.
  'afa.gen_ai.cost_micros': 'count',
} as const satisfies Readonly<Record<string, Kind>>;

export type AttributeKey = keyof typeof ATTRIBUTES;

type ValueOf<K extends Kind> = K extends 'count' ? number : string;

/** What a span may carry: every key optional, none outside the list. */
export type Attributes = {
  readonly [K in AttributeKey]?: ValueOf<(typeof ATTRIBUTES)[K]>;
};

const KINDS: ReadonlyMap<string, Kind> = new Map(Object.entries(ATTRIBUTES));

/** Whether `value` is a value of the listed key `key`. */
export function isAttributeValue(key: string, value: unknown): boolean {
  const kind = KINDS.get(key);
  if (kind === undefined) return false;
  if (kind === 'count') return Number.isSafeInteger(value) && (value as number) >= 0;
  return typeof value === 'string' && PATTERNS[kind].test(value);
}

/**
 * The listed attributes of an untrusted object, and how many keys it dropped. Every read is
 * guarded: a throwing getter drops its key, a proxy whose keys cannot be listed drops all. It
 * never throws.
 */
export function redactAttributes(raw: unknown): {
  readonly attributes: Attributes;
  readonly dropped: number;
} {
  if (typeof raw !== 'object' || raw === null) return { attributes: {}, dropped: 0 };
  let keys: string[];
  try {
    keys = Object.keys(raw);
  } catch {
    return { attributes: {}, dropped: 1 };
  }
  const kept: Record<string, string | number> = {};
  let dropped = 0;
  for (const key of keys) {
    let value: unknown;
    try {
      value = (raw as Record<string, unknown>)[key];
    } catch {
      dropped += 1;
      continue;
    }
    if (isAttributeValue(key, value)) kept[key] = value as string | number;
    else dropped += 1;
  }
  // Every key and value was checked against ATTRIBUTES just above.
  return { attributes: kept as Attributes, dropped };
}
