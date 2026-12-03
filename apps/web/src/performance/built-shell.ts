import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

/**
 * What `next build` left for one prerendered route, measured from its output folder: the static
 * HTML a visitor gets first, the JavaScript and CSS that HTML loads (framework included), the
 * Suspense boundaries it leaves waiting and the cache tags of the route. The HTML is the public
 * output; the `.meta` file beside it, which holds the tags, is Next.js's own format, not an API.
 */
export interface BuiltRoute {
  readonly route: string;
  readonly htmlBytes: number;
  /** The scripts a browser with ES modules loads: every `<script src>` but `noModule`. */
  readonly firstLoadJs: { readonly bytes: number; readonly gzip: number };
  /** The `noModule` scripts, which only a browser without ES modules loads. */
  readonly legacyJsBytes: number;
  readonly cssBytes: number;
  readonly pendingBoundaries: number;
  readonly cacheTags: readonly string[];
  /** Scripts and stylesheets it loads from outside the build folder: their bytes are unknown. */
  readonly unmeasured: readonly string[];
}

export interface ShellBudget {
  readonly htmlBytes: number;
  readonly firstLoadJsBytes: number;
  readonly cssBytes: number;
}

const withoutScripts = (html: string) => html.replace(/<script\b[^>]*>[\s\S]*?<\/script>/g, '');

/**
 * React marks a Suspense boundary still waiting for its content with `<!--$?-->`, and one left to
 * the client (an error on the server) with `<!--$!-->`: both show their fallback first. Counted
 * outside `<script>`, where the RSC payload repeats markup as text.
 */
export function pendingBoundariesIn(html: string): number {
  return withoutScripts(html).match(/<!--\$[?!]-->/g)?.length ?? 0;
}

const attribute = (tag: string, name: string) =>
  new RegExp(`\\s${name}="([^"]*)"`).exec(tag)?.[1] ?? null;

/** A file of the build folder, without a query (`?dpl=` when a deployment id is set). */
const STATIC = /^\/_next\/(static\/[^?#]+)/;

/** The build files the HTML loads, as paths under the `.next` folder. */
export function assetsIn(html: string): {
  scripts: string[];
  legacyScripts: string[];
  stylesheets: string[];
  unknown: string[];
} {
  const scripts: string[] = [];
  const legacyScripts: string[] = [];
  const stylesheets: string[] = [];
  const unknown: string[] = [];
  for (const [tag] of html.matchAll(/<script\b[^>]*>/g)) {
    const src = attribute(tag, 'src');
    if (src === null) continue;
    const file = STATIC.exec(src)?.[1];
    if (file === undefined) unknown.push(src);
    else (/\snoModule(?:=|\s|>)/i.test(tag) ? legacyScripts : scripts).push(file);
  }
  for (const [tag] of html.matchAll(/<link\b[^>]*>/g)) {
    const href = attribute(tag, 'href');
    if (href === null || attribute(tag, 'rel') !== 'stylesheet') continue;
    const file = STATIC.exec(href)?.[1];
    if (file === undefined) unknown.push(href);
    else stylesheets.push(file);
  }
  return { scripts, legacyScripts, stylesheets, unknown };
}

/** The tags of a route's `.meta` file, without Next.js's implicit `_N_T_` tags of its path. */
export function cacheTagsIn(meta: unknown): string[] {
  const headers = (meta as { headers?: Record<string, unknown> } | null)?.headers;
  const value = headers?.['x-next-cache-tags'];
  if (typeof value !== 'string') return [];
  return value.split(',').filter((tag) => tag !== '' && !tag.startsWith('_N_T_'));
}

/** `/` is `index`, `/care` is `care`: the name of the route's files in `server/app`. */
const fileOf = (route: string) => (route === '/' ? 'index' : route.slice(1));

export function readBuiltRoute(nextDir: string, route: string): BuiltRoute {
  const base = join(nextDir, 'server', 'app', fileOf(route));
  const html = readFileSync(`${base}.html`);
  const { scripts, legacyScripts, stylesheets, unknown } = assetsIn(html.toString('utf8'));
  const bytesOf = (files: readonly string[]) =>
    files.map((file) => readFileSync(join(nextDir, file)));
  const js = bytesOf(scripts);
  return {
    route,
    htmlBytes: html.byteLength,
    firstLoadJs: {
      bytes: js.reduce((sum, file) => sum + file.byteLength, 0),
      gzip: js.reduce((sum, file) => sum + gzipSync(file).byteLength, 0),
    },
    legacyJsBytes: bytesOf(legacyScripts).reduce((sum, file) => sum + file.byteLength, 0),
    cssBytes: bytesOf(stylesheets).reduce((sum, file) => sum + file.byteLength, 0),
    pendingBoundaries: pendingBoundariesIn(html.toString('utf8')),
    cacheTags: cacheTagsIn(JSON.parse(readFileSync(`${base}.meta`, 'utf8'))),
    unmeasured: unknown,
  };
}

/** What is wrong with a built route: each budget it goes over, a waiting boundary, a stray tag. */
export function shellFindings(
  built: BuiltRoute,
  budget: ShellBudget,
  isDeclaredTag: (tag: string) => boolean,
): string[] {
  const { route } = built;
  const findings: string[] = [];
  if (built.htmlBytes > budget.htmlBytes) {
    findings.push(
      `${route}: ${built.htmlBytes} B of HTML, over its budget of ${budget.htmlBytes} B`,
    );
  }
  if (built.firstLoadJs.bytes > budget.firstLoadJsBytes) {
    findings.push(
      `${route}: ${built.firstLoadJs.bytes} B of JavaScript on first load, over its budget of ${budget.firstLoadJsBytes} B`,
    );
  }
  if (built.cssBytes > budget.cssBytes) {
    findings.push(`${route}: ${built.cssBytes} B of CSS, over its budget of ${budget.cssBytes} B`);
  }
  if (built.pendingBoundaries > 0) {
    findings.push(
      `${route}: ${built.pendingBoundaries} Suspense boundaries wait in the static HTML: what they hold streams in later and shifts the page`,
    );
  }
  for (const source of built.unmeasured) {
    findings.push(
      `${route}: loads ${source}, which is not a file of the build: its bytes are not counted`,
    );
  }
  for (const tag of built.cacheTags) {
    if (!isDeclaredTag(tag)) {
      findings.push(
        `${route}: cache tag ${JSON.stringify(tag)} is of no declared family: nothing expires it`,
      );
    }
  }
  return findings;
}
