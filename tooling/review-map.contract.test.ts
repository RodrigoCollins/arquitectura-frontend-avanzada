import { existsSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { codeownersFindings, DECISIONS, OWNER } from './review-map';

/**
 * The files that are decisions, and the owner who reviews them: `DECISIONS` and
 * `.github/CODEOWNERS` name the same paths, and each path exists (AGENTS.md, "Reviewing a change").
 */
const repo = join(import.meta.dirname, '..');

describe('the decisions and their owner', () => {
  it('says what each decision is: the review map prints it', () => {
    expect(DECISIONS.filter(({ what }) => what.trim() === '').map(({ path }) => path)).toEqual([]);
  });

  it('names only paths that exist', () => {
    expect(
      DECISIONS.filter(({ path }) => !existsSync(join(repo, path))).map(({ path }) => path),
    ).toEqual([]);
  });

  it('gives each decision a line in CODEOWNERS, and owns nothing else', () => {
    expect(
      codeownersFindings(
        readFileSync(join(repo, '.github', 'CODEOWNERS'), 'utf8'),
        DECISIONS,
        OWNER,
      ),
      'Forgotten: step 2 of "Reviewing a change". A decision and its owner are listed together',
    ).toEqual([]);
  });
});
