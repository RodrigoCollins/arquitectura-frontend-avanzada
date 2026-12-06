import { defineBlock } from '@afa/registry';
import { describe, expect, it } from 'vitest';
import { z } from 'zod';
import { admitRemoteViews, composeRemotes } from './compose';

const summary = defineBlock({
  type: 'reviews-summary',
  version: 1,
  schema: z.object({ average: z.number() }),
  description: 'The average rating.',
});
const View = () => null;

describe('admitRemoteViews', () => {
  it('keeps one view per admitted type', () => {
    const views = admitRemoteViews('reviews', { views: { 'reviews-summary': View } }, [
      'reviews-summary',
    ]);
    expect(views.ok && [...views.value.keys()]).toEqual(['reviews-summary']);
  });

  it.each([
    ['no views', {}, 'exports no views'],
    ['a block without a view', { views: {} }, 'no view for "reviews-summary"'],
    [
      'a view that is not a function',
      { views: { 'reviews-summary': '<b>' } },
      'no view for "reviews-summary"',
    ],
    [
      'a view without a block',
      { views: { 'reviews-summary': View, 'reviews-list': View } },
      'a view for "reviews-list", which it exposes no block of',
    ],
  ])('refuses %s', (_, exported, detail) => {
    const views = admitRemoteViews('reviews', exported, ['reviews-summary']);
    expect(views.ok ? '' : views.error).toContain(detail);
  });
});

describe('composeRemotes', () => {
  it('names each deprecated field a ready remote still sends, for the log', () => {
    const old = defineBlock({ ...summary, component: () => 'old' } as never);
    const composed = composeRemotes(
      ['hero'],
      [
        {
          name: 'reviews',
          loaded: {
            status: 'ready',
            module: { blocks: [old], views: { 'reviews-summary': View } },
          },
        },
      ],
    );
    expect(composed.deprecated).toEqual([
      {
        name: 'reviews',
        detail: 'reviews-summary@1 sends component; rename it to summary (ADR-0005)',
      },
    ]);
  });

  it('registers a ready remote with its blocks, and its views by type', () => {
    const composed = composeRemotes(
      ['hero'],
      [
        {
          name: 'reviews',
          loaded: {
            status: 'ready',
            module: { blocks: [summary], views: { 'reviews-summary': View } },
          },
        },
      ],
    );
    expect(composed.registrations.map(({ name, state }) => [name, state.status])).toEqual([
      ['reviews', 'ready'],
    ]);
    expect(composed.views.get('reviews-summary')).toBe(View);
    expect(composed.unavailable).toEqual([]);
  });

  it('keeps an unavailable remote unavailable, and says why', () => {
    const composed = composeRemotes(
      ['hero'],
      [
        {
          name: 'reviews',
          loaded: { status: 'unavailable', detail: 'it did not load in 5000 ms' },
        },
      ],
    );
    expect(composed.registrations).toEqual([
      { name: 'reviews', state: { status: 'unavailable', detail: 'it did not load in 5000 ms' } },
    ]);
    expect(composed.unavailable).toEqual([
      { name: 'reviews', detail: 'it did not load in 5000 ms' },
    ]);
  });

  it('turns a loaded remote the host does not admit into an unavailable one', () => {
    const composed = composeRemotes(
      ['reviews-summary'],
      [
        {
          name: 'reviews',
          loaded: {
            status: 'ready',
            module: { blocks: [summary], views: { 'reviews-summary': View } },
          },
        },
      ],
    );
    expect(composed.registrations[0]?.state).toEqual({
      status: 'unavailable',
      detail: 'remote reviews: "reviews-summary" is a type the host has',
    });
  });

  it('turns a remote with blocks but no views into an unavailable one', () => {
    const composed = composeRemotes(
      [],
      [{ name: 'reviews', loaded: { status: 'ready', module: { blocks: [summary] } } }],
    );
    expect(composed.unavailable).toEqual([
      { name: 'reviews', detail: 'remote reviews: exports no views' },
    ]);
  });
});
