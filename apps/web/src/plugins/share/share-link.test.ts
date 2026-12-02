import { describe, expect, it } from 'vitest';
import { type ShareTarget, shareLink } from './share-link';

const page = { title: 'Caring for cast iron', url: 'https://example.com/care' };
const copied: string[] = [];
const clipboard = {
  writeText: async (text: string) => {
    copied.push(text);
  },
};
const failing = async () => {
  throw new Error('denied');
};

describe('shareLink', () => {
  it('copies the link', async () => {
    copied.length = 0;
    expect(await shareLink('copy', page, { clipboard })).toEqual({
      kind: 'done',
      message: 'Link copied',
    });
    expect(copied).toEqual([page.url]);
  });

  it('shares through the share sheet when the browser has one', async () => {
    const shared: unknown[] = [];
    const target: ShareTarget = { clipboard, share: async (data) => void shared.push(data) };
    expect(await shareLink('share', page, target)).toEqual({ kind: 'done', message: 'Shared' });
    expect(shared).toEqual([page]);
  });

  it('copies instead, and says so, when the browser cannot share', async () => {
    expect(await shareLink('share', page, { clipboard })).toEqual({
      kind: 'done',
      message: 'This browser cannot share: link copied',
    });
  });

  it('announces nothing when the visitor closes the share sheet', async () => {
    const share = async () => {
      throw new DOMException('closed', 'AbortError');
    };
    expect(await shareLink('share', page, { clipboard, share })).toBeNull();
  });

  it('says what failed, and never throws', async () => {
    expect(await shareLink('share', page, { clipboard, share: failing })).toEqual({
      kind: 'failed',
      message: 'Could not share this page',
    });
    expect(await shareLink('copy', page, { clipboard: { writeText: failing } })).toEqual({
      kind: 'failed',
      message: 'Could not copy the link',
    });
    expect(await shareLink('copy', page, {})).toEqual({
      kind: 'failed',
      message: 'Could not copy the link',
    });
  });
});
