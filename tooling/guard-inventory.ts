import { readdirSync, readFileSync } from 'node:fs';
import { join, relative } from 'node:path';

/**
 * What `guards.contract.test.ts` reads: the guard files of the repository, the sections and
 * steps of AGENTS.md, and the "Forgotten: step N of "<section>"" messages on both sides.
 */

/**
 * A guard by its name: a contract or characterization test, or a contract suite others run, in
 * any folder of `testing/`, `__testing__/` or `tooling/`.
 */
export const isGuardFile = (path: string): boolean =>
  /\.(contract|characterization)\.test\.tsx?$/.test(path) ||
  /(^|\/)(testing|__testing__|tooling)\/([\w.-]+\/)*[\w.-]*contract\.ts$/.test(path);

const SKIPPED_DIRS = new Set(['node_modules', '.next', 'dist', '__fixtures__', 'generated']);

/** Every TypeScript module under the folders that hold code, relative to the repository. */
export function sourcesUnder(repo: string): string[] {
  const walk = (dir: string): string[] =>
    readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
      if (entry.isDirectory()) {
        return SKIPPED_DIRS.has(entry.name) ? [] : walk(join(dir, entry.name));
      }
      return /\.tsx?$/.test(entry.name) ? [relative(repo, join(dir, entry.name))] : [];
    });
  return ['packages', 'apps', 'tooling'].flatMap((top) => walk(join(repo, top))).sort();
}

/** The guards: by name, or by what they write, a "Forgotten: step N" message. */
export function guardFilesUnder(repo: string): string[] {
  return sourcesUnder(repo).filter(
    (file) =>
      isGuardFile(file) ||
      new RegExp(FORGOTTEN.source).test(readFileSync(join(repo, file), 'utf8')),
  );
}

/** The `## ` headings of a Markdown document. */
export function headingsOf(markdown: string): string[] {
  return [...markdown.matchAll(/^## (.+)$/gm)].map(([, heading]) => heading?.trim() ?? '');
}

const FORGOTTEN = /Forgotten: step (\d+) of \\?"([^"\\]+)\\?"/g;

export interface ForgottenMessage {
  readonly file: string;
  readonly section: string;
  readonly step: number;
}

/** Every "Forgotten: step N" message a module of the repository writes. */
export function forgottenInTests(repo: string): ForgottenMessage[] {
  return sourcesUnder(repo).flatMap((file) =>
    [...readFileSync(join(repo, file), 'utf8').matchAll(FORGOTTEN)].map(([, step, section]) => ({
      file,
      section: section ?? '',
      step: Number(step),
    })),
  );
}

/** Every `(AGENTS.md, <section>)` a module of the repository points a reader to. */
export function sectionReferencesIn(repo: string): { file: string; section: string }[] {
  return sourcesUnder(repo).flatMap((file) =>
    [...readFileSync(join(repo, file), 'utf8').matchAll(/AGENTS\.md, \\?"([^"\\]+)\\?"/g)].map(
      ([, section]) => ({ file, section: section ?? '' }),
    ),
  );
}

export interface ForgottenPromise {
  /** The step the message names. */
  readonly section: string;
  readonly step: number;
  /** Where AGENTS.md quotes it. */
  readonly inSection: string;
  readonly inStep: number;
}

/** Every "Forgotten: step N" message AGENTS.md quotes, with the step that quotes it. */
export function forgottenInDocs(markdown: string): ForgottenPromise[] {
  const promises: ForgottenPromise[] = [];
  let inSection = '';
  let inStep = 0;
  // A quote may wrap onto the next line; join each step's lines before matching.
  for (const line of markdown.replace(/\n {3}/g, ' ').split('\n')) {
    const heading = /^## (.+)$/.exec(line);
    if (heading?.[1] !== undefined) {
      inSection = heading[1].trim();
      inStep = 0;
    }
    const step = /^(\d+)\. /.exec(line);
    if (step?.[1] !== undefined) inStep = Number(step[1]);
    // A paragraph after the list belongs to no step.
    else if (/^[^\s#-]/.test(line)) inStep = 0;
    for (const [, n, section] of line.matchAll(FORGOTTEN)) {
      promises.push({ section: section ?? '', step: Number(n), inSection, inStep });
    }
  }
  return promises;
}

/**
 * `<file>:<line> <call>` for each test a guard skips, marks as todo, inverts or runs only if. It
 * reads the whole text, so a chain the formatter wraps (`it.concurrent\n    .skip`) is seen.
 */
export function skippedTests(repo: string, files: readonly string[]): string[] {
  const SKIP =
    /\b(?:it|test|describe|suite)(?:\s*\.\s*(?:concurrent|sequential|each))*\s*\.\s*(?:skip|todo|skipIf|runIf|only|fails)\b/g;
  return files.flatMap((file) => {
    const source = readFileSync(join(repo, file), 'utf8');
    return [...source.matchAll(SKIP)].map(
      ({ 0: call, index }) =>
        `${file}:${source.slice(0, index).split('\n').length} ${call.replace(/\s+/g, '')}`,
    );
  });
}
