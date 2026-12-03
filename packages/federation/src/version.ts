/** A version as three numbers: major, minor, patch. */
export type Version = readonly [number, number, number];

const VERSION = /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/;
const RANGE = /^([\^~]?)(.+)$/;

/**
 * `19.3.1`, and nothing else: no `v`, no prerelease, no build metadata, no leading zeros. A
 * version the host cannot read is a version it does not agree to.
 */
export function parseVersion(text: unknown): Version | null {
  if (typeof text !== 'string') return null;
  const match = VERSION.exec(text);
  if (match === null) return null;
  const parts = match.slice(1).map(Number);
  if (!parts.every(Number.isSafeInteger)) return null;
  return [parts[0] ?? 0, parts[1] ?? 0, parts[2] ?? 0];
}

function compare(a: Version, b: Version): number {
  return a[0] - b[0] || a[1] - b[1] || a[2] - b[2];
}

/**
 * Whether `version` is inside `range`, for the three ranges a federated dependency needs:
 * exact (`4.6.7`), tilde (`~4.6.7`: same minor) and caret (`^19.3.0`: same major; below 1.0.0,
 * same minor; below 0.1.0, exact), as npm reads them. Any other range (`*`, `>=`, `||`, `x`)
 * answers `null`: the caller treats it as a disagreement, never as a match.
 */
export function satisfies(version: string, range: string): boolean | null {
  const candidate = parseVersion(version);
  const match = RANGE.exec(range);
  const floor = parseVersion(match?.[2]);
  if (candidate === null || match === null || floor === null) return null;
  if (compare(candidate, floor) < 0) return false;
  const [major, minor] = floor;
  switch (match[1]) {
    case '':
      return compare(candidate, floor) === 0;
    case '~':
      return candidate[0] === major && candidate[1] === minor;
    default:
      if (major > 0) return candidate[0] === major;
      if (minor > 0) return candidate[0] === 0 && candidate[1] === minor;
      return compare(candidate, floor) === 0;
  }
}
