import { FALLBACK_TYPE } from '@afa/registry';
import { cacheTag } from 'next/cache';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { reportFallback } from '../page-builder/report-fallback';
import { RemoteBlockView } from './remote-block';
import { pageFederation } from './remotes';

vi.mock('next/cache', () => ({ cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('../page-builder/report-fallback', () => ({ reportFallback: vi.fn() }));
vi.mock('./remotes', () => ({
  pageFederation: vi.fn(),
  remoteTag: (name: string) => `remote:${name}`,
}));

const federationWith = (view: (input: { props: unknown }) => React.ReactNode) =>
  vi.mocked(pageFederation).mockResolvedValue({
    registry: {} as never,
    views: new Map([['reviews-summary', view]]),
  });

const block = {
  id: 'reviews-1',
  remote: 'reviews',
  type: 'reviews-summary',
  version: 1,
  props: { average: 4.6 },
  raw: { type: 'reviews-summary', version: 1, props: { average: 4.6 } },
};

describe('RemoteBlockView', () => {
  afterEach(() => vi.clearAllMocks());

  it('renders the remote’s view with the resolved props, cached under the remote’s tag', async () => {
    federationWith(({ props }) => <p>{JSON.stringify(props)}</p>);
    const html = renderToStaticMarkup(await RemoteBlockView({ ...block, showFallbacks: false }));
    expect(html).toBe('<p>{&quot;average&quot;:4.6}</p>');
    expect(cacheTag).toHaveBeenCalledWith('remote:reviews');
  });

  it('turns a view that throws into a reported fallback, with the class of the error only', async () => {
    federationWith(() => {
      throw new TypeError('cannot read secret_123');
    });
    const html = renderToStaticMarkup(await RemoteBlockView({ ...block, showFallbacks: true }));
    const fallback = {
      type: FALLBACK_TYPE,
      reason: {
        kind: 'remote-unavailable',
        type: 'reviews-summary',
        remote: 'reviews',
        detail: 'its view threw a TypeError',
      },
      raw: block.raw,
    };
    expect(reportFallback).toHaveBeenCalledWith(fallback);
    expect(html).toContain('role="note"');
    expect(html).not.toContain('secret_123');
  });

  it('renders nothing in production for a view that throws', async () => {
    federationWith(() => {
      throw new Error('boom');
    });
    expect(renderToStaticMarkup(await RemoteBlockView({ ...block, showFallbacks: false }))).toBe(
      '',
    );
  });
});
