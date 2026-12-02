import { cacheLife } from 'next/cache';
import { draftMode } from 'next/headers';
import { describe, expect, it, vi } from 'vitest';
import { isPreview } from './is-preview';

vi.mock('next/cache', () => ({ cacheLife: vi.fn() }));
vi.mock('next/headers', () => ({ draftMode: vi.fn() }));

const inDraft = (isEnabled: boolean) =>
  vi.mocked(draftMode).mockResolvedValue({ isEnabled } as Awaited<ReturnType<typeof draftMode>>);

describe('isPreview', () => {
  it('is whether Draft Mode is on, cached for as long as it is off', async () => {
    inDraft(false);
    await expect(isPreview()).resolves.toBe(false);
    inDraft(true);
    await expect(isPreview()).resolves.toBe(true);
    expect(cacheLife).toHaveBeenCalledWith('max');
  });
});
