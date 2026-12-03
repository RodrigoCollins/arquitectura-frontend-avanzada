import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { defineBlock } from '../define-block';
import { type ConsumerPact, pactFindings } from './consumer-pact.contract';

/** What a consumer stores of a provider's `rating` block: the pact the provider verifies. */
const pact: ConsumerPact = {
  consumer: '@afa/shop',
  provider: 'ratings',
  expose: './blocks-v1',
  blocks: [
    { at: 'home/rating-1', block: { type: 'ratings-stars', version: 1, props: { stars: 4 } } },
    { at: 'care/rating-2', block: { type: 'ratings-stars', version: 1, props: { stars: 5 } } },
  ],
};

const v1 = defineBlock({
  type: 'ratings-stars',
  version: 1,
  description: 'A rating out of five stars.',
  schema: z.object({ stars: z.number().int().min(1).max(5) }),
});

const view = () => null;

describe('pactFindings', () => {
  it('finds nothing when the release reads every block the consumer stores', async () => {
    expect(await pactFindings(pact, { blocks: [v1], views: { 'ratings-stars': view } })).toEqual(
      [],
    );
  });

  it('names each stored block a release with a new required field no longer reads', async () => {
    const edited = defineBlock({
      type: 'ratings-stars',
      version: 1,
      description: 'A rating out of five stars, with how many people rated.',
      schema: z.object({ stars: z.number().int().min(1).max(5), count: z.number().int() }),
    });
    expect(
      await pactFindings(pact, { blocks: [edited], views: { 'ratings-stars': view } }),
    ).toEqual([
      'home/rating-1: ratings-stars v1 falls back as invalid-props at count',
      'care/rating-2: ratings-stars v1 falls back as invalid-props at count',
    ]);
  });

  it('names a version a release dropped instead of migrating', async () => {
    const v2 = defineBlock({
      type: 'ratings-stars',
      version: 2,
      description: 'A rating out of ten.',
      schema: z.object({ score: z.number().int().min(1).max(10) }),
    });
    expect((await pactFindings(pact, { blocks: [v2], views: { 'ratings-stars': view } }))[0]).toBe(
      'home/rating-1: ratings-stars v1 falls back as unsupported-version',
    );
  });

  it('reads a stored version through the migration of a release that kept it', async () => {
    const v2 = defineBlock({
      type: 'ratings-stars',
      version: 2,
      description: 'A rating out of ten.',
      schema: z.object({ score: z.number().int().min(1).max(10) }),
      migrate: { from: v1, up: ({ stars }) => ({ score: stars * 2 }) },
    });
    expect(await pactFindings(pact, { blocks: [v2], views: { 'ratings-stars': view } })).toEqual(
      [],
    );
  });

  it('names a block type the release no longer exposes, and one with no view', async () => {
    const other = defineBlock({
      type: 'ratings-bar',
      version: 1,
      description: 'A bar.',
      schema: z.object({}),
    });
    const findings = await pactFindings(pact, { blocks: [other], views: {} });
    expect(findings[0]).toBe('home/rating-1: ratings-stars v1 falls back as unknown-type');
    expect(await pactFindings(pact, { blocks: [v1], views: {} })).toEqual([
      'home/rating-1: ratings-stars has no view',
      'care/rating-2: ratings-stars has no view',
    ]);
  });

  it('says where the props fail: nested paths, several paths, and the props as a whole', async () => {
    const nested = defineBlock({
      type: 'ratings-stars',
      version: 1,
      description: 'A rating with who gave it.',
      schema: z.object({ stars: z.number().int().max(3), by: z.object({ name: z.string() }) }),
    });
    const stored: ConsumerPact = {
      ...pact,
      blocks: [
        { at: 'home/a', block: { type: 'ratings-stars', version: 1, props: { stars: 4 } } },
        { at: 'home/b', block: { type: 'ratings-stars', version: 1, props: 'four stars' } },
      ],
    };
    expect(
      await pactFindings(stored, { blocks: [nested], views: { 'ratings-stars': view } }),
    ).toEqual([
      'home/a: ratings-stars v1 falls back as invalid-props at stars, by',
      'home/b: ratings-stars v1 falls back as invalid-props at (root)',
    ]);
    const deep: ConsumerPact = {
      ...pact,
      blocks: [
        {
          at: 'home/c',
          block: { type: 'ratings-stars', version: 1, props: { stars: 1, by: { name: 7 } } },
        },
      ],
    };
    expect(
      await pactFindings(deep, { blocks: [nested], views: { 'ratings-stars': view } }),
    ).toEqual(['home/c: ratings-stars v1 falls back as invalid-props at by.name']);
  });

  it('names a migration that no longer gives valid props, with where', async () => {
    const v2 = defineBlock({
      type: 'ratings-stars',
      version: 2,
      description: 'A rating out of ten.',
      schema: z.object({ score: z.number().int().min(1).max(10) }),
      migrate: { from: v1, up: ({ stars }) => ({ score: stars * 3 }) },
    });
    expect(await pactFindings(pact, { blocks: [v2], views: { 'ratings-stars': view } })).toEqual([
      'home/rating-1: ratings-stars v1 falls back as migration-failed at score',
      'care/rating-2: ratings-stars v1 falls back as migration-failed at score',
    ]);
  });
});
