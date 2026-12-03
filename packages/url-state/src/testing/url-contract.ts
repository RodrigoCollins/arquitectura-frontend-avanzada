import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { formatQuery, type UrlCodec, type VersionDescription } from '../codec';
import type { Fields, FieldsState } from '../version';
import { queryOf, stateOf } from './arbitraries';

/**
 * A link as people shared it, and what it means: the state, or what the app shows for it (see
 * `meaning`). Not its canonical query: that changes with every version, the meaning never does.
 */
export interface PinnedLink {
  readonly search: string;
  readonly means: unknown;
}

/**
 * The contract of a URL that is public. Run it from the test file beside the codec:
 * `released` is the append-only snapshot of every version ever shipped (`codec.describe()` at
 * the time), `links` are real links pinned with their meaning. Both are edited by appending.
 */
export function urlContract<F extends Fields>(
  name: string,
  codec: UrlCodec<F>,
  pinned: {
    readonly released: readonly VersionDescription[];
    readonly links: readonly PinnedLink[];
    /**
     * What a state means to the app, in terms no version changes (the view it shows). The state
     * itself by default; a codec with more than one version needs a meaning older links share.
     */
    readonly meaning?: (state: FieldsState<F>) => unknown;
  },
): void {
  const meaning = pinned.meaning ?? ((state: FieldsState<F>) => state);
  const described = codec.describe();
  const latest = codec.versions[codec.versions.length - 1];

  describe(`${name} keeps its URL contract`, () => {
    it('never changes a released version', () => {
      for (const release of pinned.released) {
        expect(
          described.find(({ version }) => version === release.version),
          `Forgotten: version ${release.version} is released and frozen; change the URL with a new version and a migration (AGENTS.md, "Changing a URL")`,
        ).toEqual(release);
      }
    });

    it('has released every version it reads', () => {
      expect(
        described.map(({ version }) => version),
        'Forgotten: step 3 of "Changing a URL". Append the new version, as codec.describe() prints it, to the released snapshot',
      ).toEqual(pinned.released.map(({ version }) => version));
    });

    it('never gives a retired key back to a later version', () => {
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
      expect(
        reused,
        'Forgotten: a key keeps its meaning for every link that holds it; give the new meaning a new key',
      ).toEqual([]);
    });

    it.each(pinned.links.map((link) => [link.search, link] as const))(
      'reads the pinned link "%s" with the meaning it always had, in any form it writes it',
      (_, link) => {
        const decoded = codec.decode(link.search);
        expect(meaning(decoded.state), 'the link').toEqual(link.means);
        expect(meaning(codec.decode(decoded.canonical).state), 'its canonical form').toEqual(
          link.means,
        );
      },
    );

    it('reads back every state it writes, and writes it the same way again', () => {
      if (latest === undefined) return;
      fc.assert(
        fc.property(stateOf(latest), (state) => {
          const query = codec.encode(state as never);
          const decoded = codec.decode(`?${query}`);
          expect(decoded.issues).toEqual([]);
          expect(codec.encode(decoded.state)).toBe(query);
          expect(query.length).toBeLessThanOrEqual(codec.maxLength);
        }),
      );
    });

    it.each(codec.versions.slice(0, -1).map((version) => [version.version, version] as const))(
      'reads every link of version %i, and its canonical form means the same',
      (_, version) => {
        fc.assert(
          fc.property(stateOf(version), (state) => {
            const decoded = codec.decode(`?${formatQuery(version, state)}`);
            expect(decoded.issues).toEqual([]);
            expect(codec.decode(`?${decoded.canonical}`).state).toEqual(decoded.state);
          }),
        );
      },
    );

    it('reads any query without throwing, as a state it can write back', () => {
      if (latest === undefined) return;
      fc.assert(
        fc.property(queryOf(latest), (search) => {
          const decoded = codec.decode(search);
          expect(decoded.canonical).toBe(codec.encode(decoded.state));
          expect(codec.decode(decoded.canonical).canonical).toBe(decoded.canonical);
          expect(decoded.canonical.length).toBeLessThanOrEqual(codec.maxLength);
        }),
        { numRuns: 500 },
      );
    });
  });
}
