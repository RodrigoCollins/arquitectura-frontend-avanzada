import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createInstance } from '@module-federation/runtime';
import * as jsxRuntime from 'react/jsx-runtime';
import { afterAll, describe, expect, it, vi } from 'vitest';
import * as zod from 'zod';
import { buildRemote } from '../../../../tooling/remote-build';

/**
 * What the Module Federation runtime does on its own with a singleton outside the range a remote
 * asks for. Not the host's behaviour: the reason the host negotiates before the runtime runs.
 * If a release of the runtime changes this, this test says so.
 */
const built = await buildRemote(join(import.meta.dirname, '../../../reviews-remote'));
const scratch = mkdtempSync(join(tmpdir(), 'afa-mf-'));
afterAll(() => {
  built.remove();
  rmSync(scratch, { recursive: true, force: true });
});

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

  it('hands the remote the host’s copy of a module that is not a singleton, though its own is newer', async () => {
    // A path of its own: the runtime keeps each entry it imported, by URL.
    const dir = join(scratch, 'older-host');
    cpSync(built.dir, dir, { recursive: true });
    const federation = createInstance({
      name: 'older-zod-host',
      remotes: [
        { name: 'reviews', entry: pathToFileURL(join(dir, 'remoteEntry.js')).href, type: 'module' },
      ],
      shared: {
        zod: {
          version: '4.6.0',
          lib: () => zod,
          shareConfig: { singleton: false, requiredVersion: false },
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
      blocks: { schema: unknown }[];
    };
    // The remote ships zod 4.6.7 and accepts ^4.6.0: the host's 4.6.0 is the one it gets.
    expect(exposed.blocks[0]?.schema).toBeInstanceOf(zod.z.ZodObject);
  });
});
