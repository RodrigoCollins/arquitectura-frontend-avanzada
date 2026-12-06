import { describe, expect, it } from 'vitest';
import { type BudgetChange, budgetsOf, ledgerFindings } from './budget-ledger';

const change = (overrides: Partial<BudgetChange>): BudgetChange => ({
  key: '/',
  budget: 16_384,
  measured: 9_369,
  date: '2026-12-03',
  owner: 'Rodrigo Collins',
  reason: 'The first budgets of chapter 8.',
  adr: 'ADR-0003',
  ...overrides,
});

const accepted = (id: string) => id === 'ADR-0003' || id === 'ADR-0006';
const findings = (ledger: readonly BudgetChange[]) =>
  ledgerFindings(ledger, { maxDrift: 0.1, accepted });

describe('budgetsOf', () => {
  it('is the last change of each key: the ledger is the budget', () => {
    expect(
      budgetsOf([
        change({}),
        change({ key: '/cart', budget: 20_480 }),
        change({ budget: 17_408, adr: undefined }),
      ]),
    ).toEqual({ '/': 17_408, '/cart': 20_480 });
  });
});

describe('ledgerFindings', () => {
  it('lets a budget drift up to maxDrift above the last one a record accepted', () => {
    expect(findings([change({}), change({ budget: 18_022, adr: undefined })])).toEqual([]);
  });

  it('lets a budget go down with no record', () => {
    expect(findings([change({}), change({ budget: 12_288, adr: undefined })])).toEqual([]);
  });

  it('needs a record past maxDrift, and says how far the budget went and where from', () => {
    expect(
      findings([
        change({}),
        change({ budget: 17_408, date: '2026-12-04', adr: undefined }),
        change({ budget: 20_480, date: '2026-12-05', adr: undefined }),
      ]),
    ).toEqual([
      '/: 20480 B on 2026-12-05 is 25% above 16384 B, the budget ADR-0003 accepted (2026-12-03): 16384 -> 17408 -> 20480. A budget drifts at most 10% from its last decision. Write a record that accepts the new number and cite it in this change, or move code out (AGENTS.md, "Changing a route budget")',
    ]);
  });

  it('takes the last accepted record as the new baseline', () => {
    expect(
      findings([
        change({}),
        change({ budget: 32_768, date: '2026-12-05', adr: 'ADR-0006' }),
        change({ budget: 34_816, date: '2026-12-06', adr: undefined }),
      ]),
    ).toEqual([]);
  });

  it('refuses a record that is not accepted', () => {
    expect(
      findings([change({}), change({ budget: 32_768, date: '2026-12-05', adr: 'ADR-0042' })]),
    ).toEqual([
      '/: 32768 B on 2026-12-05 cites ADR-0042, which is not an accepted record that holds these budgets',
    ]);
  });

  it('checks a backfilled change only where it stands now: history is not rewritten', () => {
    const history = [change({}), change({ budget: 28_672, backfilled: '4e56c4a', adr: undefined })];
    expect(findings(history)).toEqual([
      '/: 28672 B on 2026-12-03 is 75% above 16384 B, the budget ADR-0003 accepted (2026-12-03): 16384 -> 28672. A budget drifts at most 10% from its last decision. Write a record that accepts the new number and cite it in this change, or move code out (AGENTS.md, "Changing a route budget")',
    ]);
    expect(findings([...history, change({ budget: 17_408, adr: undefined })])).toEqual([]);
  });

  it('names a change without an owner, a reason, a date in order or a measurement under its budget', () => {
    expect(
      findings([
        change({ date: '2026-12-04' }),
        change({ budget: 17_000, measured: 18_000, date: '2026-12-03', owner: ' ', reason: '' }),
      ]),
    ).toEqual([
      '/: the change of 2026-12-03 comes after one of 2026-12-04: append, never insert',
      '/: the change of 2026-12-03 has no owner: a person who answers for the number',
      '/: the change of 2026-12-03 has no reason',
      '/: the change of 2026-12-03 measured 18000 B, over its own budget of 17000 B',
    ]);
  });

  it('fails a budget or a measurement that is not a whole count of bytes', () => {
    expect(findings([change({ budget: Number.NaN, measured: -1 })])).toEqual([
      '/: the change of 2026-12-03 has a budget of NaN B, not a positive whole number',
      '/: the change of 2026-12-03 measured -1 B, not a whole number',
    ]);
  });

  it('measures each route against its own baseline, whatever another route holds', () => {
    expect(
      findings([
        change({}),
        change({ key: '/cart', budget: 40_960, adr: undefined }),
        change({ key: '/cart', budget: 40_960, adr: undefined, date: '2026-12-04' }),
      ]),
    ).toEqual([]);
  });

  it('takes the first line as the baseline when no record is cited, and says so', () => {
    expect(
      findings([
        change({ key: '/cart', budget: 20_480, adr: undefined }),
        change({ key: '/cart', budget: 23_000, adr: undefined }),
      ]),
    ).toEqual([
      '/cart: 23000 B on 2026-12-03 is 12% above 20480 B, the budget its first line accepted (2026-12-03): 20480 -> 23000. A budget drifts at most 10% from its last decision. Write a record that accepts the new number and cite it in this change, or move code out (AGENTS.md, "Changing a route budget")',
    ]);
  });

  it('allows a budget exactly at the drift, and a measurement exactly at the budget or at 0', () => {
    expect(
      ledgerFindings(
        [
          change({}),
          change({ budget: 20_480, measured: 20_480, adr: undefined }),
          change({ budget: 20_480, measured: 0, adr: undefined }),
        ],
        { maxDrift: 0.25, accepted },
      ),
    ).toEqual([]);
  });

  it('checks a line that is not backfilled even when a later line is lower', () => {
    expect(
      findings([
        change({}),
        change({ budget: 28_672, adr: undefined }),
        change({ budget: 16_384, adr: undefined }),
      ]),
    ).toHaveLength(1);
  });

  it('keeps the history going through a line whose record is not accepted', () => {
    expect(
      findings([
        change({}),
        change({ budget: 32_768, adr: 'ADR-0042' }),
        change({ budget: 33_000, adr: undefined }),
      ])[1],
    ).toContain('16384 -> 32768 -> 33000.');
  });

  it('refuses a budget of 0, a measurement of 0.5 and a reason of spaces', () => {
    expect(findings([change({ budget: 0, measured: 0.5, reason: '  ' })])).toEqual([
      '/: the change of 2026-12-03 has a budget of 0 B, not a positive whole number',
      '/: the change of 2026-12-03 measured 0.5 B, not a whole number',
      '/: the change of 2026-12-03 has no reason',
    ]);
  });

  it('refuses a date that is no day, and a line older than the line before it, of any route', () => {
    expect(
      findings([
        change({ date: '2026-12-04' }),
        change({ key: '/cart', budget: 20_480, date: '2026-12-03' }),
        change({ key: '/cart', budget: 20_480, date: 'tomorrow' }),
      ]),
    ).toEqual([
      '/cart: the change of 2026-12-03 comes after one of 2026-12-04: append, never insert',
      '/cart: the change of tomorrow has a date that is not YYYY-MM-DD',
    ]);
  });
});
