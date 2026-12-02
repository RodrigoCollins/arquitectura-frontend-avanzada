import { cacheLife, cacheTag } from 'next/cache';
import { draftMode } from 'next/headers';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getPage } from './get-page';
import { pageTag } from './page-tags';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('next/headers', () => ({ draftMode: vi.fn() }));

const inDraft = (isEnabled: boolean) =>
  vi.mocked(draftMode).mockResolvedValue({ isEnabled } as Awaited<ReturnType<typeof draftMode>>);

describe('getPage', () => {
  beforeEach(() => vi.clearAllMocks());

  it('tags the page entry with the page and with every block it holds', async () => {
    inDraft(false);
    const page = await getPage('home');
    expect(page?.blocks.length).toBeGreaterThan(0);
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith(
      pageTag('home'),
      ...(page?.blocks.map(({ id }) => `block:${id}`) ?? []),
    );
    expect(cacheLife).toHaveBeenCalledExactlyOnceWith('max');
  });

  it('reads the drafts in preview, which hold blocks not yet published', async () => {
    inDraft(false);
    const published = await getPage('home');
    inDraft(true);
    const draft = await getPage('home');
    expect(draft?.blocks.length).toBeGreaterThan(published?.blocks.length ?? 0);
  });

  it('is null for an unknown page, tagged so that creating it can invalidate it', async () => {
    inDraft(false);
    await expect(getPage('nope')).resolves.toBeNull();
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith('page:nope');
  });
});
