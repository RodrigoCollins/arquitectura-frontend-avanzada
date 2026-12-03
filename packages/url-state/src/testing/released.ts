import type { VersionDescription } from '../codec';

/** Each released version the codec no longer describes exactly as it was released. */
export function changedReleases(
  described: readonly VersionDescription[],
  released: readonly VersionDescription[],
): number[] {
  return released
    .filter((release) => {
      const now = described.find(({ version }) => version === release.version);
      return now === undefined || JSON.stringify(now) !== JSON.stringify(release);
    })
    .map(({ version }) => version);
}

/** Each key a version dropped and a later version brought back, with both versions. */
export function reusedKeys(described: readonly VersionDescription[]): string[] {
  const reused: string[] = [];
  described.forEach(({ fields }, index) => {
    const next = described[index + 1];
    if (next === undefined) return;
    for (const key of Object.keys(fields)) {
      const later = described.slice(index + 2).find((release) => key in release.fields);
      if (!(key in next.fields) && later !== undefined) {
        reused.push(`${key}: retired in version ${next.version}, back in ${later.version}`);
      }
    }
  });
  return reused;
}
