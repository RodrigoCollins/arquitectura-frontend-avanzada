import { cacheTag, revalidateTag, updateTag } from 'next/cache';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { expire, tagScope } from './next-cache';
import { tags } from './tags';

vi.mock('next/cache', () => ({ cacheTag: vi.fn(), updateTag: vi.fn(), revalidateTag: vi.fn() }));

beforeEach(() => vi.clearAllMocks());

describe('tagScope', () => {
  it('hands the tags of a declared scope to cacheTag, in one call', () => {
    tagScope('getPage', tags.page('home'), tags.block('hero-1'));
    expect(cacheTag).toHaveBeenCalledExactlyOnceWith('page:home', 'block:hero-1');
  });
});

describe('expire', () => {
  it('expires a tag now when the mutation reads its own write: updateTag', () => {
    expire('publishBlock', tags.block('hero-1'));
    expect(updateTag).toHaveBeenCalledExactlyOnceWith('block:hero-1');
    expect(revalidateTag).not.toHaveBeenCalled();
  });

  it('expires a tag in the background when stale data may be served meanwhile: revalidateTag max', () => {
    expire('catalogChanged', tags.product('KETTLE-1'));
    expect(revalidateTag).toHaveBeenCalledExactlyOnceWith('product:KETTLE-1', 'max');
    expect(updateTag).not.toHaveBeenCalled();
  });
});
