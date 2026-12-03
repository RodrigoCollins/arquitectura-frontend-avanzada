import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';
import { gzipSync } from 'node:zlib';
import { build, type Plugin } from 'rolldown';
import { hasDirective } from './client-boundary.ts';

/**
 * What a route's client code weighs, measured by a real bundler. `routeGraph` says which modules
 * a route ships; this bundles them the way a production build would (one entry that keeps every
 * export of every `'use client'` module, as the client reference manifest does; minified;
 * `NODE_ENV` set to `production`, so development branches and unused exports are dropped) and
 * weighs the result.
 *
 * The framework is left out: `react`, `react-dom` and `next` are shared by every route, versioned
 * with the framework, and not the team's code. A `'use server'` module becomes a stub of its
 * exports, because the browser gets a reference to each Server Action, never its code.
 */
export interface ClientBundle {
  /** The minified code. */
  readonly code: string;
  /** Its UTF-8 bytes: what the budget holds. */
  readonly bytes: number;
  /** Its gzip bytes, with Node's default level: what the network carries, for the report. */
  readonly gzipBytes: number;
  /**
   * Each module of the repository in the bundle, by its path from the root, with the bytes the
   * bundler rendered for it before minification: the ranking that says where a budget went.
   */
  readonly modules: readonly { readonly file: string; readonly bytes: number }[];
}

/** The framework every route shares: bundled once for the whole app, outside any route budget. */
export const FRAMEWORK = /^(?:react|react-dom|next|scheduler)(?:\/|$)/;

const ENTRY = '\0client-entry';
const SERVER_EXPORT =
  /^export\s+(?:async\s+)?(?:function\s*\*?\s*|const\s+|let\s+|var\s+)([A-Za-z_$][\w$]*)/gm;

/** The `'use client'` modules among `files`: the entries of a client bundle. */
export function islandsOf(files: readonly string[]): string[] {
  return files.filter((file) => hasDirective(readFileSync(file, 'utf8'), 'use client'));
}

/** Each absolute `http(s)` URL in `code` once, in order of first appearance. */
export function urlsIn(code: string): string[] {
  return [...new Set(code.match(/https?:\/\/[^\s"'`)\\]+/g) ?? [])];
}

function clientEntry(islands: readonly string[]): Plugin {
  const entry = islands
    .map((file, index) => `export * as island${index} from ${JSON.stringify(file)};`)
    .join('\n');
  return {
    name: 'client-entry',
    resolveId: (id) => (id === ENTRY ? id : null),
    load(id) {
      if (id === ENTRY) return entry;
      if (!/\.[cm]?[jt]sx?$/.test(id) || id.includes(`${sep}node_modules${sep}`)) return null;
      const source = readFileSync(id, 'utf8');
      if (!hasDirective(source, 'use server')) return null;
      // A reference per action, as the client gets it: the name, never the body.
      return [...source.matchAll(SERVER_EXPORT)]
        .map(([, name]) => `export function ${name}() {}`)
        .join('\n');
    },
  };
}

/** Bundles `islands` and what they import, for production, and weighs the result. */
export async function bundleClient(
  islands: readonly string[],
  rootDir: string,
): Promise<ClientBundle> {
  const { output } = await build({
    input: ENTRY,
    platform: 'browser',
    write: false,
    external: FRAMEWORK,
    plugins: [clientEntry(islands)],
    transform: { define: { 'process.env.NODE_ENV': '"production"' } },
    output: { format: 'esm', minify: true, codeSplitting: false },
    onLog(level, log, handler) {
      // Expected: the directive marks the entry; it means nothing inside one bundle.
      if (log.code === 'MODULE_LEVEL_DIRECTIVE') return;
      handler(level, log);
    },
  });
  const chunks = output.filter((item) => item.type === 'chunk');
  const code = chunks.map((chunk) => chunk.code).join('');
  const modules = chunks
    .flatMap((chunk) => Object.entries(chunk.modules))
    .filter(([id, module]) => !id.startsWith('\0') && module.renderedLength > 0)
    .map(([id, module]) => ({
      file: relative(rootDir, id).split(sep).join('/'),
      bytes: module.renderedLength,
    }))
    .sort((a, b) => b.bytes - a.bytes || (a.file < b.file ? -1 : 1));
  return {
    code,
    bytes: Buffer.byteLength(code),
    gzipBytes: gzipSync(code).byteLength,
    modules,
  };
}
