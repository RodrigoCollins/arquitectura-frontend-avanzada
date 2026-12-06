/**
 * `npm run codemod -- block-summary [paths...]`: renames the deprecated `component` of a block
 * definition to `summary` (ADR-0005) in every module under the paths (default: `packages` and
 * `apps`), then lists the uses it could not prove, each with its file and line, for a person.
 * Node runs this TypeScript as is (type stripping), so it imports with `.ts` extensions.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { definitionsIn, renameComponent } from './block-summary.ts';
import { blockComponentModules } from './fitness.ts';

const repo = join(import.meta.dirname, '..');
const [name, ...paths] = process.argv.slice(2);
if (name !== 'block-summary') {
  console.error('usage: npm run codemod -- block-summary [paths...]');
  process.exit(1);
}
// The keepers (the old path's own code and tests) are never rewritten: they are not callers.
const files = blockComponentModules(repo, paths.length > 0 ? paths : ['packages', 'apps']);
const modules = files.map((file) => ({ file, source: readFileSync(file, 'utf8') }));
const definitions = definitionsIn(modules);
let renamed = 0;
const left: string[] = [];
for (const { file, source } of modules) {
  const result = renameComponent(source, file, definitions);
  if (result.renamed > 0) {
    writeFileSync(file, result.source);
    console.log(`${relative(repo, file)}: ${result.renamed} renamed`);
  }
  renamed += result.renamed;
  for (const use of result.left) left.push(`${relative(repo, use.file)}:${use.line} (${use.kind})`);
}
console.log(`${renamed} use(s) of component renamed to summary.`);
if (left.length > 0) {
  console.log(`${left.length} left to a person, the codemod cannot prove them:`);
  for (const line of left) console.log(`  ${line}`);
}
