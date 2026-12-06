const OWNER = 'Rodrigo Collins';

/**
 * Every change of a route's client budget, oldest first: the budget is the last line of its route
 * (`budgetsOf`), so a budget changes only by appending a line, in the change that needs it. A line
 * says what the route ships with the change, who answers for the number and why; a change that
 * leaves a budget more than `MAX_DRIFT` above the last one a decision record accepted cites a
 * record of its own (AGENTS.md, "Changing a route budget").
 *
 * The lines before chapter 16 were written after the fact, from the commits they name, with the
 * measurements those commits and the book recorded. Plain data: the contract reads it as the
 * `BudgetChange` lines of `tooling/budget-ledger.ts`, which an app module may not import.
 */
export const ROUTE_BUDGET_LEDGER = [
  {
    key: '/',
    budget: 16_384,
    measured: 9_369,
    date: '2026-12-03',
    owner: OWNER,
    reason:
      'Chapter 8, the first budgets: a power of two with room for the optimistic checkout of chapter 11, not for a runtime library.',
    adr: 'ADR-0003',
    backfilled: '270be65',
  },
  {
    key: '/care',
    budget: 16_384,
    measured: 8_932,
    date: '2026-12-03',
    owner: OWNER,
    reason: 'Chapter 8, the first budgets, as for /.',
    adr: 'ADR-0003',
    backfilled: '270be65',
  },
  {
    key: '/',
    budget: 20_480,
    measured: 19_156,
    date: '2026-12-03',
    owner: OWNER,
    reason:
      'Chapter 10: the workspace URL (codec, versions, address-bar adapters) ships on every route, about 9.8 KB.',
    backfilled: '56621de',
  },
  {
    key: '/care',
    budget: 20_480,
    measured: 18_719,
    date: '2026-12-03',
    owner: OWNER,
    reason: 'Chapter 10: the workspace URL, as for /.',
    backfilled: '56621de',
  },
  {
    key: '/',
    budget: 28_672,
    measured: 24_529,
    date: '2026-12-03',
    owner: OWNER,
    reason:
      'Chapter 11: the cart sync engine and its browser root, in the root layout, add about 5.4 KB.',
    backfilled: '4e56c4a',
  },
  {
    key: '/care',
    budget: 28_672,
    measured: 24_092,
    date: '2026-12-03',
    owner: OWNER,
    reason: 'Chapter 11: the cart sync, as for /.',
    backfilled: '4e56c4a',
  },
  {
    key: '/cart',
    budget: 20_480,
    measured: 13_468,
    date: '2026-12-03',
    owner: OWNER,
    reason: 'Chapter 11: the checkout route, with the budget every route had then.',
    adr: 'ADR-0003',
    backfilled: 'a837e65',
  },
  {
    key: '/cart',
    budget: 17_408,
    measured: 13_468,
    date: '2026-12-03',
    owner: OWNER,
    reason: 'Chapter 13: the slack ratchet found 7,012 B of room that no one chose.',
    backfilled: 'df2cb65',
  },
  {
    key: '/',
    budget: 32_768,
    measured: 30_789,
    date: '2026-12-03',
    owner: OWNER,
    reason:
      "Chapter 15: the browser's tracer, its beacon and the traced push, about 6 KB; the OpenTelemetry browser SDK would be 48 KB.",
    backfilled: '1e738fe',
  },
  {
    key: '/care',
    budget: 32_768,
    measured: 30_352,
    date: '2026-12-03',
    owner: OWNER,
    reason: "Chapter 15: the browser's tracer, as for /.",
    backfilled: '1e738fe',
  },
  {
    key: '/cart',
    budget: 20_480,
    measured: 19_482,
    date: '2026-12-03',
    owner: OWNER,
    reason: "Chapter 15: the browser's tracer adds about 6 KB here too.",
    backfilled: '1e738fe',
  },
  {
    key: '/',
    budget: 32_768,
    measured: 30_789,
    date: '2026-12-05',
    owner: OWNER,
    reason:
      'Chapter 16: three raises doubled the budget of chapter 8, and no one decided the sum. ADR-0006 accepts it and says what the next step must choose.',
    adr: 'ADR-0006',
  },
  {
    key: '/care',
    budget: 32_768,
    measured: 30_352,
    date: '2026-12-05',
    owner: OWNER,
    reason: 'Chapter 16: ADR-0006, as for /.',
    adr: 'ADR-0006',
  },
] as const;
