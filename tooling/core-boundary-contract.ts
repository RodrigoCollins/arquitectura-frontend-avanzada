import { describe, expect, it } from 'vitest';
import { type CoreRule, coreFilesOf, globalFindings, importFindings } from './core-boundary.ts';

/**
 * The boundaries contract of one core, as a package's `boundaries.contract.test.ts` runs it.
 * `finds` names modules the walk must see: a guard that checks no file passes forever, so the
 * first test fails when the rule's folder or filter stops matching the code.
 */
export function coreBoundaryContract(rule: CoreRule, finds: readonly string[]): void {
  const files = coreFilesOf(rule);

  describe(`${rule.name} boundaries`, () => {
    it('finds the modules it guards', () => {
      expect(
        files.map(({ path }) => path),
        `the rule of ${rule.name} checks no file it should: is srcDir or outside wrong?`,
      ).toEqual(expect.arrayContaining([...finds]));
    });

    it('imports only what it may', () => {
      expect(
        importFindings(files, rule),
        `Forgotten: ${rule.why} (AGENTS.md, "Core boundaries")`,
      ).toEqual([]);
    });

    if (rule.runtimeFree === true) {
      it('names no global of one runtime', () => {
        expect(
          globalFindings(files, rule),
          `Forgotten: ${rule.name} runs in every runtime; ask for the capability through a port (AGENTS.md, "Core boundaries")`,
        ).toEqual([]);
      });
    }
  });
}
