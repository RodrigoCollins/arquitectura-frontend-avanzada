import { isDate } from './adr.ts';

/**
 * The history of a set of budgets, as data: every change of a budget is a line of its ledger, with
 * the number, what was measured, the date, the person who answers for it, the reason and, for a
 * change that moves the baseline, the decision record that accepted it. The current budgets are
 * the last line of each key (`budgetsOf`), so a budget cannot change without a line.
 *
 * Chapter 13's ratchet (`slackFindings`) pushes a budget down when the code leaves it far above
 * what it ships; this pushes the other way. Each raise can be small and reasonable, and the sum
 * of them never discussed: 16 KiB became 32 KiB for `/` in three raises. A budget may drift at most
 * `maxDrift` above the last budget a record accepted; past that, the change needs a record of its
 * own, which is the conversation the drift would otherwise skip.
 */
export interface BudgetChange {
  /** What the budget is of: a route. */
  readonly key: string;
  /** The new budget, in bytes. */
  readonly budget: number;
  /** What it shipped, in bytes, with the change it was set for. */
  readonly measured: number;
  /** `YYYY-MM-DD`. Lines are appended, never inserted. */
  readonly date: string;
  /** The person who answers for the number. */
  readonly owner: string;
  readonly reason: string;
  /** The accepted decision record that makes this budget the new baseline. */
  readonly adr?: string | undefined;
  /** The commit it was taken from, for a line written after the fact. */
  readonly backfilled?: string | undefined;
}

/** The current budget of each key: the last line of its history. */
export function budgetsOf(ledger: readonly BudgetChange[]): Record<string, number> {
  return Object.fromEntries(ledger.map(({ key, budget }) => [key, budget]));
}

const isBytes = (value: number) => Number.isSafeInteger(value) && value >= 0;

/**
 * What is wrong with the ledger, in the words of what to do. A line written after the fact
 * (`backfilled`) is held to the drift only if it is still the current budget: the rule did not
 * exist when it was written, and history is not rewritten, but where a budget stands now is
 * always checked.
 */
export function ledgerFindings(
  ledger: readonly BudgetChange[],
  options: { readonly maxDrift: number; readonly accepted: (adr: string) => boolean },
): string[] {
  const { maxDrift, accepted } = options;
  const findings: string[] = [];
  // Append-only across the whole ledger: a line is never older than the line before it.
  ledger.forEach((change, index) => {
    const previous = ledger[index - 1];
    const at = `${change.key}: the change of ${change.date}`;
    if (!isDate(change.date)) findings.push(`${at} has a date that is not YYYY-MM-DD`);
    else if (previous !== undefined && change.date < previous.date) {
      findings.push(`${at} comes after one of ${previous.date}: append, never insert`);
    }
  });
  const keys = [...new Set(ledger.map(({ key }) => key))];
  for (const key of keys) {
    const history = ledger.filter((change) => change.key === key);
    let baseline: BudgetChange | undefined;
    let since: number[] = [];
    history.forEach((change, index) => {
      const at = `${key}: the change of ${change.date}`;
      if (!(Number.isSafeInteger(change.budget) && change.budget > 0)) {
        findings.push(`${at} has a budget of ${change.budget} B, not a positive whole number`);
      }
      if (!isBytes(change.measured)) {
        findings.push(`${at} measured ${change.measured} B, not a whole number`);
      }
      if (change.owner.trim() === '') {
        findings.push(`${at} has no owner: a person who answers for the number`);
      }
      if (change.reason.trim() === '') findings.push(`${at} has no reason`);
      if (!(change.measured <= change.budget)) {
        if (isBytes(change.measured) && Number.isSafeInteger(change.budget)) {
          findings.push(
            `${at} measured ${change.measured} B, over its own budget of ${change.budget} B`,
          );
        }
      }
      if (change.adr !== undefined) {
        if (accepted(change.adr)) {
          baseline = change;
          since = [change.budget];
          return;
        }
        // One finding for one cause: the record, not the drift it was meant to accept.
        findings.push(
          `${key}: ${change.budget} B on ${change.date} cites ${change.adr}, which is not an accepted record that holds these budgets`,
        );
        since.push(change.budget);
        return;
      }
      baseline ??= change;
      if (since.length === 0) {
        since = [change.budget];
        return;
      }
      since.push(change.budget);
      const checked = change.backfilled === undefined || index === history.length - 1;
      // `!(a <= b)`: a budget that is not a number fails instead of passing.
      if (checked && !(change.budget <= baseline.budget * (1 + maxDrift))) {
        const drift = Math.round((change.budget / baseline.budget - 1) * 100);
        findings.push(
          `${key}: ${change.budget} B on ${change.date} is ${drift}% above ${baseline.budget} B, the budget ${baseline.adr ?? 'its first line'} accepted (${baseline.date}): ${since.join(' -> ')}. A budget drifts at most ${Math.round(maxDrift * 100)}% from its last decision. Write a record that accepts the new number and cite it in this change, or move code out (AGENTS.md, "Changing a route budget")`,
        );
      }
    });
  }
  return findings;
}
