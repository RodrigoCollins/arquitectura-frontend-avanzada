import { describe, expect, it } from 'vitest';
import { codeownersFindings, ratchetMoves, reviewMap } from './review-map';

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
      'c: removed (its migration ended)',
      'd: new, at 2',
    ]);
  });
});

describe('codeownersFindings', () => {
  it('holds CODEOWNERS to the decisions: each one owned, nothing else', () => {
    const owners = '# comment\n/docs/adr/ @RodrigoCollins\n/README.md @RodrigoCollins\n';
    expect(codeownersFindings(owners, decisions)).toEqual([
      'tooling/ratchet.json is a decision and has no line in .github/CODEOWNERS',
      'README.md is owned in .github/CODEOWNERS and is not a decision of DECISIONS (tooling/review-map.ts)',
    ]);
  });

  it('is quiet when the two agree', () => {
    const owners = '/docs/adr/ @RodrigoCollins\n/tooling/ratchet.json @RodrigoCollins\n';
    expect(codeownersFindings(owners, decisions)).toEqual([]);
  });
});
