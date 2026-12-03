import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInstance } from '@module-federation/runtime';
import * as jsxRuntime from 'react/jsx-runtime';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { buildRemote } from '../../../../tooling/remote-build';

/**
 * What the Module Federation runtime does on its own with a singleton outside the range a remote
 * asks for. Not the host's behaviour: the reason the host negotiates before the runtime runs.
 * If a release of the runtime changes this, this test says so.
 */
const built = await buildRemote(join(import.meta.dirname, '../../../reviews-remote'));
afterAll(() => built.remove());

describe('@module-federation/runtime, left alone', () => {
  it('warns about a singleton out of range, then hands the remote the host’s copy anyway', async () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    // The host's JSX runtime, marked: an element the remote creates with it says so.
    const mark =
      <A extends unknown[]>(make: (...args: A) => object) =>
      (...args: A) => ({
        ...make(...args),
        fromHost: true,
      });
    const marked = { ...jsxRuntime, jsx: mark(jsxRuntime.jsx), jsxs: mark(jsxRuntime.jsxs) };
    const federation = createInstance({
      name: 'lenient-host',
      remotes: [
        {
          name: 'reviews',
          entry: pathToFileURL(join(built.dir, 'remoteEntry.js')).href,
          type: 'module',
        },
      ],
      shared: {
        'react/jsx-runtime': {
          version: '18.3.1',
          lib: () => marked,
          shareConfig: { singleton: true, requiredVersion: '^18.3.1' },
        },
      },
      plugins: [
        {
          name: 'entry',
          loadEntry: ({ remoteInfo }) => import(/* @vite-ignore */ remoteInfo.entry),
        },
      ],
    });
    const exposed = (await federation.loadRemote('reviews/blocks-v1')) as {
      views: Record<string, (input: { props: unknown }) => { fromHost?: boolean }>;
    };
    const element = exposed.views['reviews-summary']?.({
      props: { title: 'R', average: 4, count: 1, highlights: [] },
    });
    expect(element?.fromHost).toBe(true);
    expect(warn.mock.calls.flat().join(' ')).toContain(
      'Version 18.3.1 from lenient-host of shared singleton module react/jsx-runtime does not satisfy the requirement of reviews which needs ^19.3.0',
    );
    warn.mockRestore();
  });
});
