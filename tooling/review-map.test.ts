import { describe, expect, it } from 'vitest';
import { codeownersFindings, editedRecords, ratchetMoves, reviewMap } from './review-map';

const decisions = [
  { path: 'docs/adr/', what: 'decision records' },
  { path: 'tooling/ratchet.json', what: 'what is left of each migration' },
];
const guards = ['tooling/fitness.contract.test.ts'];

describe('reviewMap: what a change asks of its reviewer', () => {
  it('puts the decisions first, then the guards, then the code', () => {
    expect(
      reviewMap(
        [
          'packages/registry/src/define-block.ts',
          'tooling/fitness.contract.test.ts',
          'docs/adr/0007-x.md',
          'tooling/ratchet.json',
        ],
        { decisions, guards },
      ),
    ).toEqual({
      decisions: [
        'docs/adr/0007-x.md (decision records)',
        'tooling/ratchet.json (what is left of each migration)',
      ],
      guards: ['tooling/fitness.contract.test.ts'],
      code: ['packages/registry/src/define-block.ts'],
    });
  });
});

describe('ratchetMoves', () => {
  it('names each count that moved, and flags the one that went up', () => {
    expect(ratchetMoves({ a: 8, b: 40, c: 0, e: 3 }, { a: 1, b: 41, d: 2, e: 3 })).toEqual([
      'a: 8 -> 1',
      'b: 40 -> 41, UP: a ratchet only goes down; ask why',
      'c: removed at 0 (its migration ended)',
      'd: new, at 2',
    ]);
  });
});

describe('codeownersFindings', () => {
  it('holds CODEOWNERS to the decisions: each one owned, nothing else', () => {
    const owners = '# comment\n/docs/adr/ @RodrigoCollins\n/README.md @RodrigoCollins\n';
    expect(codeownersFindings(owners, decisions, '@RodrigoCollins')).toEqual([
      'tooling/ratchet.json is a decision and has no line in .github/CODEOWNERS',
      'README.md is owned in .github/CODEOWNERS and is not a decision of DECISIONS (tooling/review-map.ts)',
    ]);
  });

  it('is quiet when the two agree', () => {
    const owners = '/docs/adr/ @RodrigoCollins\n/tooling/ratchet.json @RodrigoCollins\n';
    expect(codeownersFindings(owners, decisions, '@RodrigoCollins')).toEqual([]);
  });
});

describe('found by the review of chapter 16', () => {
  it('flags a metric removed before its count reached 0', () => {
    expect(ratchetMoves({ a: 3 }, {})).toEqual([
      'a: removed at 3, not at 0: a migration ends at 0; ask why',
    ]);
  });

  it('holds each decision to its owner: no owner, another owner, or a later line without one', () => {
    expect(
      codeownersFindings(
        '/docs/adr/ @RodrigoCollins\n/docs/adr/\n/tooling/ratchet.json @someone\n',
        decisions,
        '@RodrigoCollins',
      ),
    ).toEqual([
      'docs/adr/ is not reviewed by @RodrigoCollins in .github/CODEOWNERS (the last line for a path wins)',
      'tooling/ratchet.json is not reviewed by @RodrigoCollins in .github/CODEOWNERS (the last line for a path wins)',
    ]);
  });

  it('names a decision record that a change edits or deletes: a record is superseded, never edited', () => {
    expect(
      editedRecords([
        { status: 'A', file: 'docs/adr/0008-new.md' },
        { status: 'M', file: 'docs/adr/0003-a-client-budget-per-route.md' },
        { status: 'D', file: 'docs/adr/0002-the-workspace-layers.md' },
        { status: 'M', file: 'AGENTS.md' },
      ]),
    ).toEqual([
      'docs/adr/0002-the-workspace-layers.md (deleted)',
      'docs/adr/0003-a-client-budget-per-route.md (edited)',
    ]);
  });
});
