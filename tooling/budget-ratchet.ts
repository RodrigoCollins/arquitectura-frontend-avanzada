/**
 * A budget is a ceiling, and a ceiling far above the code is no ceiling: the room between them
 * fills with whatever comes next, unchosen. The ratchet holds each budget near what it measures,
 * so a budget goes down with the code by itself and goes up only in a commit that says why.
 */

const roundUpToKiB = (bytes: number) => Math.ceil(bytes / 1_024) * 1_024;

/**
 * For each measured route whose budget leaves more than `maxRoom` bytes: what to lower it to.
 * The new budget leaves half the room, so the next small change does not trip it again.
 */
export function slackFindings(
  measured: Readonly<Record<string, number>>,
  budgets: Readonly<Record<string, number>>,
  maxRoom: number,
): string[] {
  const room = maxRoom / 2;
  return Object.entries(measured).flatMap(([route, bytes]) => {
    const budget = budgets[route];
    if (budget === undefined || budget - bytes <= maxRoom) return [];
    return [
      `${route} ships ${bytes} B under a budget of ${budget} B: ${budget - bytes} B of room, over the ${maxRoom} B a budget may leave. Lower it to ${roundUpToKiB(bytes + room)} B (what it ships plus ${room} B, in whole KiB)`,
    ];
  });
}
