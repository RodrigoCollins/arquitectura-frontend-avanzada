import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  forgottenInDocs,
  forgottenInTests,
  guardFilesUnder,
  headingsOf,
  sectionReferencesIn,
  skippedTests,
} from './guard-inventory';
import { GUARDS } from './guards';

/**
 * The guards of the repository, checked as a system: each one is listed with what it protects,
 * the rule it holds is a section of AGENTS.md, its proof exists, the "Forgotten:" messages and
 * the steps of AGENTS.md agree in both directions, and no guard skips a test.
 */
const repo = join(import.meta.dirname, '..');
const agents = readFileSync(join(repo, 'AGENTS.md'), 'utf8');
const found = guardFilesUnder(repo);
const listed = Object.keys(GUARDS).sort();

describe('the guards of the repository', () => {
  it('lists every guard, and lists no file that is not one', () => {
    expect(
      found.filter((file) => !listed.includes(file)),
      'Forgotten: step 3 of "Adding a guard". List it in GUARDS of tooling/guards.ts, with what it protects',
    ).toEqual([]);
    expect(listed.filter((file) => !found.includes(file))).toEqual([]);
  });

  it('names, for each guard, a section of AGENTS.md that states its rule', () => {
    const headings = headingsOf(agents);
    expect(
      Object.entries(GUARDS)
        .filter(([, { section }]) => !headings.includes(section))
        .map(([file, { section }]) => `${file}: "${section}"`),
    ).toEqual([]);
  });

  it('points each (AGENTS.md, <section>) of a message at a section that exists', () => {
    const headings = headingsOf(agents);
    expect(
      sectionReferencesIn(repo)
        .filter(({ section }) => !headings.includes(section))
        .map(({ file, section }) => `${file}: "${section}"`),
    ).toEqual([]);
  });

  it('points each proof at a test that exists', () => {
    expect(
      Object.entries(GUARDS)
        .filter(([, { proof }]) => proof !== null && !existsSync(join(repo, proof)))
        .map(([file, { proof }]) => `${file}: ${proof}`),
    ).toEqual([]);
  });

  it('quotes, at its step of AGENTS.md, each "Forgotten: step" message a test writes', () => {
    const quoted = new Set(
      forgottenInDocs(agents).map(({ inSection, inStep }) => `step ${inStep} of "${inSection}"`),
    );
    expect(
      forgottenInTests(repo)
        .filter(({ section, step }) => !quoted.has(`step ${step} of "${section}"`))
        .map(({ file, section, step }) => `${file}: step ${step} of "${section}"`),
      'Forgotten: a message names a step of AGENTS.md, and that step quotes it; rename, renumber or reword both together',
    ).toEqual([]);
  });

  it('keeps each promise of AGENTS.md: a step that names its message has a test that fails with it', () => {
    const emitted = new Set(
      forgottenInTests(repo).map(({ section, step }) => `step ${step} of "${section}"`),
    );
    expect(
      forgottenInDocs(agents)
        .map(({ section, step }) => `step ${step} of "${section}"`)
        .filter((message) => !emitted.has(message)),
    ).toEqual([]);
  });

  it('quotes in each step of AGENTS.md the message of that very step', () => {
    expect(
      forgottenInDocs(agents)
        .filter(({ section, step, inSection, inStep }) => section !== inSection || step !== inStep)
        .map(
          ({ section, step, inSection, inStep }) =>
            `step ${inStep} of "${inSection}" quotes step ${step} of "${section}"`,
        ),
    ).toEqual([]);
  });

  it('skips no test: a skipped guard is a guard nobody sees switched off', () => {
    expect(skippedTests(repo, found)).toEqual([]);
  });
});
