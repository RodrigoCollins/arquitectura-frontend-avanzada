import { dirname, join } from 'node:path';
import { parseAst } from 'rolldown/parseAst';

/**
 * The block-component deprecation (ADR-0005), as code: where the old field is used, and the
 * codemod that renames it to `summary`. Both read the module with Oxc (`rolldown/parseAst`), so a
 * comment or a string that spells `component` is not a use, and both share one finder, so the
 * fitness function counts exactly what the codemod would see.
 *
 * TypeScript 7 ships no stable compiler API, so the finder knows no types. It proves a read is a
 * read of a block definition only through names: a const this module assigns `defineBlock(...)`,
 * or an import of a name another module exports that way. Any other `.component` read, and any
 * type that names the field, is counted and left to a person, with its line: a finder that
 * over-counts asks someone; one that under-counts lets the old path live on.
 */

/** One use of the deprecated field. `fixable`: the codemod rewrites it. */
export interface ComponentUse {
  readonly file: string;
  readonly line: number;
  /** A key of a `defineBlock` config, a read of `.component`, or a type that names it. */
  readonly kind: 'config' | 'read' | 'type';
  readonly fixable: boolean;
}

/** The definitions each module exports, by absolute path: `export const hero = defineBlock(…)`. */
export type Definitions = ReadonlyMap<string, ReadonlySet<string>>;

type Node = { readonly type?: unknown; readonly [key: string]: unknown };

interface Edit {
  readonly start: number;
  readonly end: number;
  readonly text: string;
}

interface Found extends ComponentUse {
  readonly edit: Edit | null;
}

const FIELD = 'component';
const REPLACEMENT = 'summary';
const EXTENSIONS = ['', '.ts', '.tsx', '/index.ts', '/index.tsx'];

function programOf(source: string, file: string): Node {
  return parseAst(source, {
    lang: /x$/.test(file) ? 'tsx' : 'ts',
    sourceType: 'module',
  }) as unknown as Node;
}

const isNode = (value: unknown): value is Node => typeof value === 'object' && value !== null;

const nameOf = (node: unknown): string | null =>
  isNode(node) && node.type === 'Identifier' && typeof node['name'] === 'string'
    ? node['name']
    : null;

function isDefineBlockCall(node: unknown): boolean {
  if (!isNode(node) || node.type !== 'CallExpression') return false;
  const callee = node['callee'];
  if (nameOf(callee) === 'defineBlock') return true;
  return (
    isNode(callee) &&
    callee.type === 'MemberExpression' &&
    nameOf(callee['property']) === 'defineBlock'
  );
}

function walk(node: unknown, visit: (node: Node) => void): void {
  if (Array.isArray(node)) {
    for (const item of node) walk(item, visit);
    return;
  }
  if (!isNode(node)) return;
  visit(node);
  for (const key of Object.keys(node)) {
    const child = node[key];
    if (typeof child === 'object' && child !== null) walk(child, visit);
  }
}

/** The names a module binds to a `defineBlock(...)` call: `const hero = defineBlock(...)`. */
function localDefinitions(program: Node): Set<string> {
  const names = new Set<string>();
  walk(program, (node) => {
    if (node.type !== 'VariableDeclarator' || !isDefineBlockCall(node['init'])) return;
    const name = nameOf(node['id']);
    if (name !== null) names.add(name);
  });
  return names;
}

/** Every definition each module exports, as `definitionsIn` reads them: pass one of the codemod. */
export function definitionsIn(
  modules: readonly { readonly file: string; readonly source: string }[],
): Map<string, Set<string>> {
  const found = new Map<string, Set<string>>();
  for (const { file, source } of modules) {
    const exported = new Set<string>();
    for (const statement of (programOf(source, file)['body'] as Node[] | undefined) ?? []) {
      const declaration = statement['declaration'] as Node | undefined;
      if (
        statement.type !== 'ExportNamedDeclaration' ||
        declaration?.type !== 'VariableDeclaration'
      ) {
        continue;
      }
      for (const declarator of (declaration['declarations'] as Node[] | undefined) ?? []) {
        const name = nameOf(declarator['id']);
        if (name !== null && isDefineBlockCall(declarator['init'])) exported.add(name);
      }
    }
    if (exported.size > 0) found.set(file, exported);
  }
  return found;
}

/** The local names this module imports from a module that exports them as definitions. */
function importedDefinitions(program: Node, file: string, definitions: Definitions): Set<string> {
  const names = new Set<string>();
  for (const statement of (program['body'] as Node[] | undefined) ?? []) {
    if (statement.type !== 'ImportDeclaration') continue;
    const from = (statement['source'] as Node | undefined)?.['value'];
    if (typeof from !== 'string' || !from.startsWith('.')) continue;
    const base = join(dirname(file), from);
    const exported = EXTENSIONS.map((extension) => definitions.get(`${base}${extension}`)).find(
      (set) => set !== undefined,
    );
    if (exported === undefined) continue;
    for (const specifier of (statement['specifiers'] as Node[] | undefined) ?? []) {
      const imported = nameOf(specifier['imported']);
      const local = nameOf(specifier['local']);
      if (imported !== null && local !== null && exported.has(imported)) names.add(local);
    }
  }
  return names;
}

function lineAt(source: string, offset: number): number {
  let line = 1;
  for (let index = 0; index < offset; index += 1) if (source.charCodeAt(index) === 10) line += 1;
  return line;
}

function find(source: string, file: string, definitions: Definitions): Found[] {
  const program = programOf(source, file);
  const known = new Set([
    ...localDefinitions(program),
    ...importedDefinitions(program, file, definitions),
  ]);
  const found: Found[] = [];
  const add = (at: Node, kind: ComponentUse['kind'], edit: Edit | null) =>
    found.push({
      file,
      line: lineAt(source, at['start'] as number),
      kind,
      fixable: edit !== null,
      edit,
    });
  walk(program, (node) => {
    if (isDefineBlockCall(node)) {
      const [config] = (node['arguments'] as Node[] | undefined) ?? [];
      if (config?.type !== 'ObjectExpression') return;
      for (const property of (config['properties'] as Node[] | undefined) ?? []) {
        const key = property['key'] as Node | undefined;
        if (
          property.type !== 'Property' ||
          property['computed'] === true ||
          nameOf(key) !== FIELD
        ) {
          continue;
        }
        const at = property as Node & { start: number; end: number };
        const keyNode = key as Node & { start: number; end: number };
        add(
          at,
          'config',
          property['shorthand'] === true
            ? { start: at.start, end: at.end, text: `${REPLACEMENT}: ${FIELD}` }
            : { start: keyNode.start, end: keyNode.end, text: REPLACEMENT },
        );
      }
      return;
    }
    if (node.type === 'MemberExpression' && node['computed'] !== true) {
      const property = node['property'] as (Node & { start: number; end: number }) | undefined;
      if (property === undefined || nameOf(property) !== FIELD) return;
      const object = nameOf(node['object']);
      const edit =
        object !== null && known.has(object)
          ? { start: property.start, end: property.end, text: REPLACEMENT }
          : null;
      add(node, 'read', edit);
      return;
    }
    if (node.type === 'TSPropertySignature' && nameOf(node['key']) === FIELD)
      add(node, 'type', null);
  });
  return found.sort((a, b) => a.line - b.line);
}

/** Every use of the deprecated field in one module: what the deprecation's fitness test counts. */
export function componentUses(
  source: string,
  file: string,
  definitions: Definitions,
): ComponentUse[] {
  return find(source, file, definitions).map(({ edit: _, ...use }) => use);
}

/**
 * The codemod: the module with every use it can prove renamed to `summary`, how many it renamed,
 * and the uses it left to a person. Running it twice changes nothing the second time.
 */
export function renameComponent(
  source: string,
  file: string,
  definitions: Definitions,
): { readonly source: string; readonly renamed: number; readonly left: ComponentUse[] } {
  const found = find(source, file, definitions);
  const edits = found.flatMap(({ edit }) => (edit === null ? [] : [edit]));
  let next = source;
  // From the end, so each edit's offsets still point at the text it was found in.
  for (const { start, end, text } of [...edits].sort((a, b) => b.start - a.start)) {
    next = `${next.slice(0, start)}${text}${next.slice(end)}`;
  }
  const left = found.filter(({ edit }) => edit === null).map(({ edit: _, ...use }) => use);
  return { source: next, renamed: edits.length, left };
}
