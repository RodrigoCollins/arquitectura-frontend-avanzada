/**
 * `node packages/tokens/src/cli.ts build`: compiles the DTCG sources into `generated/`, then warns
 * about every deprecated token still used under `apps/`.
 * `node packages/tokens/src/cli.ts codemod [paths...]`: rewrites those uses to their
 * replacements (default: `apps/`).
 * Node runs this TypeScript as is (type stripping), so it imports with `.ts` extensions.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { buildTokens, GENERATED, REPO_DIR, sourceFiles } from './build.ts';
import { deprecationsOf, findDeprecatedUses, migrate } from './deprecation.ts';
import { formatIssue } from './issues.ts';

const [command = 'build', ...paths] = process.argv.slice(2);
const built = buildTokens();
if (!built.ok) {
  for (const found of built.issues) console.error(formatIssue(found));
  console.error(`${built.issues.length} issue(s): nothing was written.`);
  process.exit(1);
}
const deprecations = deprecationsOf(built.compiled);
const roots = (paths.length > 0 ? paths : ['apps']).map((path) => join(REPO_DIR, path));

if (command === 'build') {
  writeFileSync(GENERATED.css, built.css);
  writeFileSync(GENERATED.ts, built.ts);
  console.log(
    `${built.compiled.tokens.length} tokens -> ${relative(REPO_DIR, GENERATED.css)}, ${relative(REPO_DIR, GENERATED.ts)}`,
  );
  for (const file of sourceFiles(roots)) {
    for (const use of findDeprecatedUses(readFileSync(file, 'utf8'), deprecations)) {
      const message = deprecations.find(({ path }) => path === use.path)?.message ?? 'deprecated.';
      console.warn(
        `warning DEPRECATED_TOKEN ${relative(REPO_DIR, file)}:${use.line} ${use.found}: ${message} Run \`npm run tokens:codemod\`.`,
      );
    }
  }
} else if (command === 'codemod') {
  let total = 0;
  for (const file of sourceFiles(roots)) {
    const { text, replaced } = migrate(readFileSync(file, 'utf8'), deprecations);
    if (replaced === 0) continue;
    writeFileSync(file, text);
    total += replaced;
    console.log(`${relative(REPO_DIR, file)}: ${replaced}`);
  }
  console.log(`${total} use(s) of deprecated tokens rewritten.`);
} else {
  console.error(`Unknown command "${command}": use build or codemod.`);
  process.exit(1);
}
