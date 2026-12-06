/**
 * A ratchet over counts: each metric of `tooling/fitness.ts` (uses of an old path, guards with no
 * decision record) may stay where `tooling/ratchet.json` holds it or go down, never up. A count
 * under the ratchet fails too, with the number to write: the ratchet follows the code down, so
 * the next use of the old path cannot spend the room a removal left. Every comparison is written
 * `!(count <= max)`: a count that is not a number fails instead of passing.
 */
export function ratchetFindings(
  measured: Readonly<Record<string, number>>,
  ratchet: Readonly<Record<string, number>>,
  file: string,
): string[] {
  const isCount = (value: number) => Number.isSafeInteger(value) && value >= 0;
  const findings = Object.entries(measured).flatMap(([id, count]): string[] => {
    const max = ratchet[id];
    if (max === undefined)
      return [`${id}: measured, and not in ${file}. Add it with its count, ${count}`];
    if (!isCount(count)) return [`${id}: ${count} is not a count`];
    if (!isCount(max)) return [`${id}: the ratchet holds ${max}, which is not a count`];
    if (!(count <= max)) {
      return [
        `${id}: ${count}, over the ${max} the ratchet allows. A change added to what this metric counts: use the new path (npm run fitness lists each one)`,
      ];
    }
    if (count < max) {
      return [
        `${id}: ${count}, under the ${max} the ratchet allows. Lower it to ${count} in ${file}, in the commit that removed them`,
      ];
    }
    return [];
  });
  const stale = Object.keys(ratchet)
    .filter((id) => !Object.hasOwn(measured, id))
    .map((id) => `${id}: in ${file}, and nothing measures it. Remove the line with the metric`);
  return [...findings, ...stale];
}
