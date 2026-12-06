import { describe, expect, it } from 'vitest';
import { type Adr, adrFindings, mentionsIn, parseAdr } from './adr';

const record = (
  fields: string,
  body = '## Context\n\nA.\n\n## Decision\n\nB.\n\n## Consequences\n\nC.\n',
) => `---\n${fields}\n---\n\n# Title\n\n${body}`;

const ACCEPTED = `id: ADR-0001
title: Record decisions next to their guards
status: accepted
date: 2026-12-05
owner: Rodrigo Collins
guards:
  - tooling/adr.contract.test.ts`;

const parsed = (file: string, text: string): Adr => {
  const { adr, issues } = parseAdr(file, text);
  if (adr === null) throw new Error(issues.join('; '));
  return adr;
};

const one = parsed('docs/adr/0001-record-decisions.md', record(ACCEPTED));
const exists = () => true;

describe('parseAdr', () => {
  it('reads the front matter and the sections', () => {
    expect(one).toEqual({
      file: 'docs/adr/0001-record-decisions.md',
      id: 'ADR-0001',
      title: 'Record decisions next to their guards',
      status: 'accepted',
      date: '2026-12-05',
      owner: 'Rodrigo Collins',
      guards: ['tooling/adr.contract.test.ts'],
      supersedes: null,
      supersededBy: null,
      sections: ['Context', 'Decision', 'Consequences'],
    });
  });

  it('names what a record without front matter, or with an unknown field, lacks', () => {
    expect(parseAdr('docs/adr/0002-x.md', '# Title\n').issues).toEqual([
      'docs/adr/0002-x.md: no front matter between --- lines',
    ]);
    expect(parseAdr('docs/adr/0002-x.md', record(`${ACCEPTED}\nreviewer: Ana`)).issues).toEqual([
      'docs/adr/0002-x.md: unknown field "reviewer"',
    ]);
  });
});

describe('adrFindings', () => {
  const links = { 'tooling/adr.contract.test.ts': ['ADR-0001'] };

  it('is quiet for a record and a guard that name each other', () => {
    expect(adrFindings({ adrs: [one], links, mentions: [], exists })).toEqual([]);
  });

  it('fails a record whose guard does not link back, and a guard that links no record', () => {
    expect(
      adrFindings({
        adrs: [one],
        links: { 'tooling/adr.contract.test.ts': [] },
        mentions: [],
        exists,
      }),
    ).toEqual([
      'ADR-0001 names tooling/adr.contract.test.ts, whose row in GUARDS does not link it: add "ADR-0001" to its adrs',
    ]);
    expect(
      adrFindings({
        adrs: [one],
        links: { ...links, 'tooling/workspace.contract.test.ts': ['ADR-0001'] },
        mentions: [],
        exists,
      }),
    ).toEqual([
      'tooling/workspace.contract.test.ts links ADR-0001, which does not name it: add it to the guards of docs/adr/0001-record-decisions.md',
    ]);
  });

  it('fails an accepted record with no guard: a decision nothing holds is a wish', () => {
    const wish = parsed(
      'docs/adr/0001-record-decisions.md',
      record(ACCEPTED.replace(/guards:\n.*$/s, 'guards:')),
    );
    expect(adrFindings({ adrs: [wish], links: {}, mentions: [], exists })).toEqual([
      'ADR-0001 is accepted and names no guard: a decision nothing holds is a wish. Name the guard that holds it, or keep it proposed',
    ]);
  });

  it('fails a guard file that does not exist and a guard that is not in GUARDS', () => {
    expect(adrFindings({ adrs: [one], links: {}, mentions: [], exists: () => false })).toEqual([
      'ADR-0001 names tooling/adr.contract.test.ts, which does not exist',
      'ADR-0001 names tooling/adr.contract.test.ts, which is not a guard of GUARDS (tooling/guards.ts)',
    ]);
  });

  it('fails a number out of sequence, a file named for another number, a bad date and a missing section', () => {
    const third = parsed(
      'docs/adr/0004-x.md',
      record(
        ACCEPTED.replace('ADR-0001', 'ADR-0003').replace('2026-12-05', '5 Dec 2026'),
        '## Context\n\nA.\n',
      ),
    );
    expect(
      adrFindings({
        adrs: [one, third],
        links: { ...links, 'tooling/adr.contract.test.ts': ['ADR-0001', 'ADR-0003'] },
        mentions: [],
        exists,
      }),
    ).toEqual([
      'docs/adr/0004-x.md: its id is ADR-0003; the file of ADR-0003 starts with 0003-',
      'ADR-0003: the records count up from ADR-0001 with no gap; expected ADR-0002',
      'ADR-0003: date "5 Dec 2026" is not YYYY-MM-DD',
      'ADR-0003: missing the sections Decision, Consequences',
    ]);
  });

  it('moves the links of a superseded record to the one that replaces it', () => {
    const old = parsed(
      'docs/adr/0001-record-decisions.md',
      record(ACCEPTED.replace('status: accepted', 'status: superseded\nsuperseded-by: ADR-0002')),
    );
    const next = parsed(
      'docs/adr/0002-next.md',
      record(ACCEPTED.replace('ADR-0001', 'ADR-0002').concat('\nsupersedes: ADR-0001')),
    );
    expect(
      adrFindings({
        adrs: [old, next],
        links: { 'tooling/adr.contract.test.ts': ['ADR-0001', 'ADR-0002'] },
        mentions: [],
        exists,
      }),
    ).toEqual([
      'tooling/adr.contract.test.ts links ADR-0001, which is superseded by ADR-0002: link the record in force',
    ]);
  });

  it('fails a superseded record whose successor does not say so', () => {
    const old = parsed(
      'docs/adr/0001-record-decisions.md',
      record(ACCEPTED.replace('status: accepted', 'status: superseded\nsuperseded-by: ADR-0002')),
    );
    expect(adrFindings({ adrs: [old], links: {}, mentions: [], exists })).toEqual([
      'ADR-0001 is superseded by ADR-0002, which does not exist or does not say supersedes: ADR-0001',
    ]);
  });

  it('fails a mention of a record that does not exist, with the file and line', () => {
    expect(
      adrFindings({
        adrs: [one],
        links,
        mentions: [{ file: 'packages/registry/src/define-block.ts', line: 7, id: 'ADR-0009' }],
        exists,
      }),
    ).toEqual(['packages/registry/src/define-block.ts:7 mentions ADR-0009, which does not exist']);
  });
});

describe('mentionsIn', () => {
  it('finds every ADR-NNNN in a text, with its line', () => {
    expect(mentionsIn('a.ts', 'x\n// Use summary (ADR-0005), not ADR-12.\nADR-0001')).toEqual([
      { file: 'a.ts', line: 2, id: 'ADR-0005' },
      { file: 'a.ts', line: 3, id: 'ADR-0001' },
    ]);
  });
});
