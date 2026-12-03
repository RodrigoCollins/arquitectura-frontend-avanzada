import { describe, expect, it } from 'vitest';
import type { VersionDescription } from '../codec';
import { changedReleases, reusedKeys } from './released';

const token = { kind: 'token', pattern: '^[a-z]+$', maxLength: 8 } as const;
const v1: VersionDescription = { version: 1, fields: { tab: token, block: token } };
const v2: VersionDescription = { version: 2, fields: { panel: token } };

describe('changedReleases', () => {
  it('finds a released version described otherwise, or no longer described', () => {
    expect(changedReleases([v1, v2], [v1, v2])).toEqual([]);
    const edited = { version: 1, fields: { tab: { ...token, maxLength: 9 }, block: token } };
    expect(changedReleases([edited, v2], [v1, v2])).toEqual([1]);
    expect(changedReleases([v2], [v1])).toEqual([1]);
  });

  it('sees a change of field order: the canonical query writes the fields in that order', () => {
    const reordered = { version: 1, fields: { block: token, tab: token } };
    expect(changedReleases([reordered], [v1])).toEqual([1]);
  });
});

describe('reusedKeys', () => {
  it('finds a key a version dropped and a later one brought back', () => {
    const v3 = { version: 3, fields: { panel: token, block: token } };
    expect(reusedKeys([v1, v2])).toEqual([]);
    expect(reusedKeys([v1, v2, v3])).toEqual(['block: retired in version 2, back in 3']);
  });
});
