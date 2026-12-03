import type { Result } from './result';

/** At most this many shared modules, exposes or assets in one list. */
export const MAX_MANIFEST_ENTRIES = 64;
const MAX_TEXT = 256;

const NAME = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/;
/** A file inside the remote's folder: relative, no `..`, no scheme, no query. */
const ASSET = /^(?!.*(?:^|\/)\.\.?(?:\/|$))[\w@.-]+(?:\/[\w@.-]+)*\.(?:js|mjs|css)$/;
/** The entry: one file at the root of the remote's folder. */
const ENTRY = /^[\w@-][\w@.-]*\.m?js$/;

export interface SharedDeclaration {
  readonly name: string;
  /** The version the remote was built with, and ships as its own copy. */
  readonly version: string;
  readonly singleton: boolean;
  /** The range the remote accepts from the host. */
  readonly requiredVersion: string;
  /** The files of the remote's own copy, loaded only when the host does not provide one. */
  readonly assets: readonly string[];
}

export interface ExposeDeclaration {
  readonly path: string;
  /** Every file the exposed module loads: its sync files first, then the async ones. */
  readonly assets: readonly string[];
}

/** The part of a Module Federation 2 `mf-manifest.json` the host reads, checked and copied. */
export interface FederationManifest {
  readonly name: string;
  readonly version: string;
  readonly remoteEntry: { readonly file: string; readonly type: string };
  readonly shared: readonly SharedDeclaration[];
  readonly exposes: readonly ExposeDeclaration[];
}

class Unreadable extends Error {}

/** The reason this module wrote, or a generic one: `instanceof` itself may throw on a proxy. */
function reasonOf(error: unknown): string {
  try {
    if (error instanceof Unreadable) return error.message;
  } catch {
    // A thrown value that is not ours.
  }
  return 'unreadable manifest';
}

function field(value: unknown, key: string, where: string): unknown {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) {
    throw new Unreadable(`${where} is not an object`);
  }
  try {
    return (value as Record<string, unknown>)[key];
  } catch {
    // Never the message: it would go to a log, and it is the remote's text.
    throw new Unreadable(`reading ${where}.${key} threw`);
  }
}

function text(value: unknown, where: string, pattern?: RegExp): string {
  if (typeof value !== 'string' || value.length > MAX_TEXT || (pattern && !pattern.test(value))) {
    throw new Unreadable(`${where} is not a valid string`);
  }
  return value;
}

/** The items of a list, by index, its length read once and bounded before any item. */
function list<T>(value: unknown, where: string, read: (item: unknown, at: string) => T): T[] {
  if (!Array.isArray(value)) throw new Unreadable(`${where} is not an array`);
  const length: number = value.length;
  if (length > MAX_MANIFEST_ENTRIES) {
    throw new Unreadable(`${where} has ${length} entries; the most is ${MAX_MANIFEST_ENTRIES}`);
  }
  const items: T[] = [];
  for (let index = 0; index < length; index += 1) {
    let item: unknown;
    try {
      item = value[index];
    } catch {
      throw new Unreadable(`reading ${where} ${index} threw`);
    }
    items.push(read(item, `${where} ${index}`));
  }
  return items;
}

function assetsOf(value: unknown, where: string): string[] {
  const js = field(field(value, 'assets', where), 'js', `${where}.assets`);
  const read = (key: string) =>
    list(field(js, key, `${where}.assets.js`), `${where} ${key} asset`, (item, at) =>
      text(item, `${at} (a file inside the remote)`, ASSET),
    );
  return [...read('sync'), ...read('async')];
}

/**
 * Reads an `mf-manifest.json` as untrusted data: the remote's name, its entry (an ES module at
 * the root of the remote's folder), the modules it shares and what it exposes. Every asset is a
 * path inside the remote's folder, so the host resolves them against the one location it chose
 * for the remote; the manifest's `publicPath` is ignored for the same reason. It never throws.
 */
export function readManifest(raw: unknown): Result<FederationManifest, string> {
  try {
    const meta = field(raw, 'metaData', 'manifest');
    const entry = field(meta, 'remoteEntry', 'metaData');
    if (field(entry, 'path', 'remoteEntry') !== '') {
      throw new Unreadable('remoteEntry is not at the root of the remote');
    }
    const manifest: FederationManifest = {
      name: text(field(raw, 'name', 'manifest'), 'name', NAME),
      version: text(
        field(field(meta, 'buildInfo', 'metaData'), 'buildVersion', 'buildInfo'),
        'buildVersion',
      ),
      remoteEntry: Object.freeze({
        file: text(field(entry, 'name', 'remoteEntry'), 'remoteEntry name', ENTRY),
        type: text(field(entry, 'type', 'remoteEntry'), 'remoteEntry type'),
      }),
      shared: list(field(raw, 'shared', 'manifest'), 'shared', (item, at) => {
        const singleton = field(item, 'singleton', at);
        if (typeof singleton !== 'boolean')
          throw new Unreadable(`${at} singleton is not a boolean`);
        return Object.freeze({
          name: text(field(item, 'name', at), `${at} name`),
          version: text(field(item, 'version', at), `${at} version`),
          singleton,
          requiredVersion: text(field(item, 'requiredVersion', at), `${at} requiredVersion`),
          assets: Object.freeze(assetsOf(item, at)),
        });
      }),
      exposes: list(field(raw, 'exposes', 'manifest'), 'exposes', (item, at) =>
        Object.freeze({
          path: text(field(item, 'path', at), `${at} path`),
          assets: Object.freeze(assetsOf(item, at)),
        }),
      ),
    };
    return {
      ok: true,
      value: Object.freeze({
        ...manifest,
        shared: Object.freeze(manifest.shared),
        exposes: Object.freeze(manifest.exposes),
      }),
    };
  } catch (error) {
    return {
      ok: false,
      error: reasonOf(error),
    };
  }
}
