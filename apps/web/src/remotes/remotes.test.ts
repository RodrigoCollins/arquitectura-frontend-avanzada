import { describe, expect, it, vi } from 'vitest';
import { loadRemote } from './load-remote';
import { pageFederation } from './remotes';

vi.mock('./load-remote', () => ({ loadRemote: vi.fn() }));

describe('pageFederation', () => {
  it('composes once per process, and forgets a composition that failed', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    vi.mocked(loadRemote)
      .mockRejectedValueOnce(new Error('a broken loader'))
      .mockResolvedValue({ status: 'unavailable', detail: 'not deployed' });
    await expect(pageFederation()).rejects.toThrow('a broken loader');
    const federation = await pageFederation();
    expect(federation.registry.remoteOf('reviews-summary')).toBe('reviews');
    expect(await pageFederation()).toBe(federation);
    expect(loadRemote).toHaveBeenCalledTimes(2);
  });
});
