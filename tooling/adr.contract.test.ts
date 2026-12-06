import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { adrFindings, mentionsIn, parseAdr } from './adr';
import { sourcesUnder } from './guard-inventory';
import { GUARDS } from './guards';

/**
 * The decision records of `docs/adr/` and the guards of `GUARDS`, held to each other: a record
 * names the guards that hold it, each of them links it back, and every `ADR-NNNN` any file
 * mentions exists (AGENTS.md, "Decision records").
 */
const repo = join(import.meta.dirname, '..');
const ADR_DIR = 'docs/adr';
// Their planted records are not mentions of real ones.
const PLANTED = ['tooling/adr.test.ts', 'tooling/budget-ledger.test.ts'];

const files = readdirSync(join(repo, ADR_DIR))
  .filter((name) => name.endsWith('.md'))
  .sort()
  .map((name) => `${ADR_DIR}/${name}`);
const read = (file: string) => readFileSync(join(repo, file), 'utf8');
const parsed = files.map((file) => parseAdr(file, read(file)));
const adrs = parsed.flatMap(({ adr }) => (adr === null ? [] : [adr]));

const markdown = (dir: string): string[] =>
  existsSync(join(repo, dir))
    ? readdirSync(join(repo, dir), { recursive: true, encoding: 'utf8' })
        .filter((name) => name.endsWith('.md'))
        .map((name) => `${dir}/${name}`)
    : [];
const mentioned = [
  ...sourcesUnder(repo).filter((file) => !PLANTED.includes(file)),
  'AGENTS.md',
  'README.md',
  'README.es.md',
  ...markdown('docs'),
  ...markdown('.claude/skills'),
];

describe('decision records', () => {
  it('finds the records', () => {
    expect(adrs.length).toBeGreaterThan(0);
  });

  it('reads every record', () => {
    expect(parsed.flatMap(({ issues }) => issues)).toEqual([]);
  });

  it('holds each record and its guards to each other, and every mention to a record', () => {
    expect(
      adrFindings({
        adrs,
        links: Object.fromEntries(
          Object.entries(GUARDS).map(([file, { adrs: linked }]) => [file, linked ?? []]),
        ),
        mentions: mentioned.flatMap((file) => mentionsIn(file, read(file))),
        exists: (file) => existsSync(join(repo, file)),
      }),
      'Forgotten: step 3 of "Recording a decision". A record and its guards name each other',
    ).toEqual([]);
  });
});
