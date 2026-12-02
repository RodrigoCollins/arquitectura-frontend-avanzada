import { loadPlanOf } from '@afa/registry';
import { describe, expect, it } from 'vitest';
import seed from '../content/pages.json';
import { appRegistry } from './registry';

/**
 * Next.js 16 limits (cacheTag reference): at most 128 tags per call, 256 characters per tag;
 * longer tags are skipped and extra tags dropped, with only a console warning. A dropped tag is a
 * block that preview can no longer invalidate, so the seed is checked against both limits.
 */
const MAX_TAGS = 128;
const MAX_TAG_LENGTH = 256;

const versions = Object.values(seed.pages).flatMap((page) =>
  (['published', 'draft'] as const).map((version) =>
    page.blocks.flatMap((stored) => {
      const block = stored[version];
      return block === null ? [] : [{ id: stored.id, block }];
    }),
  ),
);

describe('cache tags of the content', () => {
  it('fit one cacheTag call per page: the page tag and one tag per block', () => {
    for (const blocks of versions) expect(1 + blocks.length).toBeLessThanOrEqual(MAX_TAGS);
  });

  it('fit the limits for every block that loads data', async () => {
    const tooLong: string[] = [];
    for (const blocks of versions) {
      for (const { id, block } of blocks) {
        if (!appRegistry.has(block.type)) continue;
        const resolved = await appRegistry.resolveBlock(block);
        if (!resolved.ok) continue;
        const tags = loadPlanOf(appRegistry, resolved.value, id)?.tags ?? [];
        expect(tags.length).toBeLessThanOrEqual(MAX_TAGS);
        tooLong.push(...tags.filter((tag) => tag.length > MAX_TAG_LENGTH));
      }
    }
    expect(tooLong).toEqual([]);
  });
});
