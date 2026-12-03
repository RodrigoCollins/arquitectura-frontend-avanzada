import { cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as jsxRuntime from 'react/jsx-runtime';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { buildRemote } from '../../../../tooling/remote-build';
import { blocksContract, hostShared } from './host-shared';
import { loadRemote, type RemoteHost } from './load-remote';

const built = await buildRemote(join(import.meta.dirname, '../../../reviews-remote'));
const scratch = mkdtempSync(join(tmpdir(), 'afa-host-'));
afterAll(() => {
  built.remove();
  rmSync(scratch, { recursive: true, force: true });
});

const host: RemoteHost = { shared: hostShared, contract: blocksContract, timeoutMs: 5_000 };

/** A remote folder with this manifest text and an entry that must never be imported. */
const folderWith = (name: string, manifest: string) => {
  const dir = join(scratch, name);
  mkdirSync(dir);
  writeFileSync(join(dir, 'mf-manifest.json'), manifest);
  return dir;
};

/**
 * A copy of the built remote at a new path. The runtime keeps every entry it imported for the
 * life of the process, by URL: a test that must see a fresh import needs a URL of its own.
 */
const copyOfRemote = (name: string) => {
  const dir = join(scratch, name);
  cpSync(built.dir, dir, { recursive: true });
  return dir;
};

type Exposed = {
  blocks: readonly { schema: unknown }[];
  views: Record<string, (input: { props: unknown }) => React.ReactNode>;
};

describe('loadRemote', () => {
  it('loads ./blocks-v1 through the Module Federation runtime, on the host’s React and zod', async () => {
    // The host's JSX runtime, marked: an element the remote creates with it says so.
    const mark =
      <A extends unknown[]>(make: (...args: A) => object) =>
      (...args: A) => ({
        ...make(...args),
        fromHost: true,
      });
    const marked = { ...jsxRuntime, jsx: mark(jsxRuntime.jsx), jsxs: mark(jsxRuntime.jsxs) };
    const shared = { ...hostShared, 'react/jsx-runtime': { version: '19.3.1', lib: () => marked } };
    const loaded = await loadRemote('reviews', copyOfRemote('ready'), { ...host, shared });
    expect(loaded.status).toBe('ready');
    if (loaded.status !== 'ready') return;
    const { blocks, views } = loaded.module as Exposed;
    // One zod in the process: the remote's schema is an instance of the host's classes.
    expect(blocks[0]?.schema).toBeInstanceOf(z.ZodObject);
    const element = views['reviews-summary']?.({
      props: { title: 'Reviews', average: 4.5, count: 2, highlights: [] },
    });
    expect((element as { fromHost?: boolean }).fromHost).toBe(true);
    expect(renderToStaticMarkup(element)).toContain('4.5 out of 5, from 2 reviews');
  });

  it('answers unavailable for a remote with no folder configured', async () => {
    expect(await loadRemote('reviews', undefined, host)).toEqual({
      status: 'unavailable',
      detail: 'no folder is configured for remote reviews',
    });
  });

  it('answers unavailable for a folder without a manifest', async () => {
    const loaded = await loadRemote('reviews', join(scratch, 'missing'), host);
    expect(loaded).toEqual({
      status: 'unavailable',
      detail: 'its mf-manifest.json cannot be read (ENOENT)',
    });
  });

  it('answers unavailable for a manifest that is not JSON, or not a manifest', async () => {
    const notJson = await loadRemote('reviews', folderWith('not-json', '{'), host);
    expect(notJson).toEqual({ status: 'unavailable', detail: 'its mf-manifest.json is not JSON' });
    const notManifest = await loadRemote('reviews', folderWith('not-manifest', '{}'), host);
    expect(notManifest).toEqual({ status: 'unavailable', detail: 'metaData is not an object' });
  });

  it('refuses a remote whose manifest names another remote', async () => {
    const loaded = await loadRemote('ratings', built.dir, host);
    expect(loaded).toEqual({
      status: 'unavailable',
      detail: 'the manifest is of remote reviews, not ratings',
    });
  });

  it('refuses a remote it cannot agree with, without importing any of its code', async () => {
    const importEntry = vi.fn();
    const older = {
      ...hostShared,
      react: { ...hostShared['react'], version: '18.3.1' },
    } as typeof hostShared;
    const loaded = await loadRemote('reviews', built.dir, { ...host, shared: older, importEntry });
    expect(loaded).toEqual({
      status: 'unavailable',
      detail: 'VERSION_MISMATCH react: the remote needs react ^19.3.0; the host provides 18.3.1',
    });
    expect(importEntry).not.toHaveBeenCalled();
  });

  it('answers unavailable when the entry throws, with the class of the error and never its message', async () => {
    const importEntry = vi.fn(async () => {
      throw new TypeError('token tok_123 rejected by cdn.internal');
    });
    const loaded = await loadRemote('reviews', copyOfRemote('throws'), { ...host, importEntry });
    expect(loaded.status).toBe('unavailable');
    expect(loaded.status === 'unavailable' && loaded.detail).toMatch(/TypeError$/);
    expect(JSON.stringify(loaded)).not.toContain('tok_123');
  });

  it('answers unavailable for an entry that is not a federation container', async () => {
    const importEntry = vi.fn(async () => ({ default: 'not a container' }));
    const loaded = await loadRemote('reviews', copyOfRemote('not-a-container'), {
      ...host,
      importEntry,
    });
    expect(loaded.status).toBe('unavailable');
  });

  it('gives up on a remote that does not answer in time', async () => {
    const importEntry = () => new Promise<never>(() => {});
    const dir = copyOfRemote('slow');
    const loaded = await loadRemote('reviews', dir, { ...host, timeoutMs: 20, importEntry });
    expect(loaded).toEqual({ status: 'unavailable', detail: 'it did not load in 20 ms' });
  });
});
