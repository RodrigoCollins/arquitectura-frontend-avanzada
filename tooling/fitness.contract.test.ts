import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { METRICS, measure } from './fitness';
import { ratchetFindings } from './ratchet';

/**
 * Migration fitness, as a guard: every migration in flight counts what is left of its old path,
 * and the count may only go down (AGENTS.md, "Evolving an API").
 */
const repo = join(import.meta.dirname, '..');
const RATCHET_FILE = 'tooling/ratchet.json';
const ratchet: Record<string, number> = JSON.parse(readFileSync(join(repo, RATCHET_FILE), 'utf8'));
const measured = measure(repo);

describe('migration fitness', () => {
  it('lets each count of an old path go down, never up', () => {
    expect(
      ratchetFindings(measured, ratchet, RATCHET_FILE),
      'Forgotten: step 4 of "Evolving an API". Keep tooling/ratchet.json at what npm run fitness counts',
    ).toEqual([]);
  });

  it('names, for each migration, its decision record and an exit anyone can check', () => {
    expect(
      METRICS.filter(
        ({ adr, exit }) =>
          !/^ADR-\d{4}$/.test(adr) || exit.trim() === '' || /major version/.test(exit),
      ).map(({ id }) => id),
    ).toEqual([]);
  });
});
