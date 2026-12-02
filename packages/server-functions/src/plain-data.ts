/**
 * What may cross from a server function to its caller: JSON values plus `undefined`. React's
 * protocol serializes more (Date, Map, typed arrays, promises), and the repository allows less on
 * purpose: a value a caller can store, log or send back again unchanged.
 */
export type PlainData =
  | string
  | number
  | boolean
  | null
  | undefined
  | readonly PlainData[]
  | { readonly [key: string]: PlainData };

/**
 * Whether a value is plain data, checked at run time: no function, symbol, bigint, class
 * instance (Date and Map included), null-prototype object, accessor property, symbol key or
 * cycle. A proxy whose traps throw is not plain data. Never throws.
 */
export function isPlainData(value: unknown): boolean {
  try {
    return check(value, new Set());
  } catch {
    return false;
  }
}

function check(value: unknown, path: Set<object>): boolean {
  if (value === null || value === undefined) return true;
  const kind = typeof value;
  if (kind === 'string' || kind === 'number' || kind === 'boolean') return true;
  if (kind !== 'object') return false;
  const object = value as object;
  if (path.has(object)) return false;
  const prototype = Object.getPrototypeOf(object);
  const isArray = Array.isArray(object);
  if (prototype !== (isArray ? Array.prototype : Object.prototype)) return false;
  const keys = Reflect.ownKeys(object);
  path.add(object);
  for (const key of keys) {
    if (typeof key === 'symbol') return false;
    if (isArray && key === 'length') continue;
    const descriptor = Object.getOwnPropertyDescriptor(object, key);
    if (descriptor === undefined || !('value' in descriptor)) return false;
    if (!check(descriptor.value, path)) return false;
  }
  path.delete(object);
  return true;
}
