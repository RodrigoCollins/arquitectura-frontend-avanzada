import { execFile } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, relative } from 'node:path';
import { promisify } from 'node:util';

/**
 * A planted test runs a contract suite against an implementation with one bug put there on
 * purpose, so some of its tests are meant to fail. The root Vitest run leaves `*.planted.test.ts`
 * out; `runPlanted` runs them in a child Vitest with `planted.vitest.config.ts` and reads its JSON
 * report, so a test can say which tests of the suite each planted bug fails.
 */
export interface PlantedRun {
  /** The planted files the child run found, relative to the repository. */
  readonly files: readonly string[];
  /**
   * For each suite whose top-level describe reads `<subject> meets the <label> contract`: the
   * subject, and the titles of its tests that failed, in order. An empty list is a planted bug
   * the suite does not catch.
   */
  readonly failing: (label: string) => Readonly<Record<string, readonly string[]>>;
}

interface Assertion {
  readonly ancestorTitles: readonly string[];
  readonly title: string;
  readonly status: string;
}

interface Report {
  readonly testResults: readonly {
    readonly name: string;
    readonly assertionResults: readonly Assertion[];
  }[];
}

const repo = join(import.meta.dirname, '..');

export async function runPlanted(): Promise<PlantedRun> {
  const dir = mkdtempSync(join(tmpdir(), 'afa-planted-'));
  const output = join(dir, 'report.json');
  try {
    // The child fails by design (its tests are meant to fail): its exit code says nothing here.
    await promisify(execFile)(
      process.execPath,
      [
        join(repo, 'node_modules', 'vitest', 'vitest.mjs'),
        'run',
        '--config',
        join(repo, 'tooling', 'planted.vitest.config.ts'),
        '--reporter=json',
        `--outputFile=${output}`,
      ],
      { cwd: repo },
    ).catch(() => undefined);
    const report: Report = JSON.parse(readFileSync(output, 'utf8'));
    const assertions = report.testResults.flatMap(({ assertionResults }) => assertionResults);
    return {
      files: report.testResults.map(({ name }) => relative(repo, name)).sort(),
      failing: (label) => {
        const suffix = ` meets the ${label} contract`;
        const bySubject: Record<string, string[]> = {};
        for (const { ancestorTitles, title, status } of assertions) {
          const [top = ''] = ancestorTitles;
          if (!top.endsWith(suffix)) continue;
          const subject = top.slice(0, -suffix.length);
          const failed = bySubject[subject] ?? [];
          bySubject[subject] = status === 'failed' ? [...failed, title] : failed;
        }
        return bySubject;
      },
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
