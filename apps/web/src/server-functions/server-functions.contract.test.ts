import { readFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { isServerFunction } from '@afa/server-functions';
import { describe, expect, it, vi } from 'vitest';
import { filesUnder } from '../../../../tooling/client-boundary';
import {
  inlineServerDirectives,
  serverExports,
  serverModules,
} from '../../../../tooling/server-boundary';
import { serverFunctions } from '.';

vi.mock('next/cache', () => ({ updateTag: vi.fn(), cacheLife: vi.fn(), cacheTag: vi.fn() }));
vi.mock('next/headers', () => ({ draftMode: vi.fn() }));

const repo = join(import.meta.dirname, '..', '..', '..', '..');
const roots = [
  join(repo, 'apps', 'web', 'src'),
  ...['registry', 'blocks-react', 'plugins', 'tokens', 'ui', 'server-functions'].map((name) =>
    join(repo, 'packages', name, 'src'),
  ),
];

/**
 * Pinned on purpose. Each `'use server'` module is a set of public endpoints, so a new one is a
 * decision made in the same change as this list.
 */
const SERVER_ACTION_MODULES = ['apps/web/src/app/actions.ts'];

/**
 * Every server function of the app and its policy. A new function, or a policy that changes
 * (above all to `public`), fails here until the list says so.
 */
const SERVER_FUNCTIONS = {
  publishBlock: 'draft-editor',
  proposeBlock: 'draft-editor',
  quoteCart: 'public',
  syncCart: 'public',
};

describe('server functions', () => {
  it('lists every "use server" module', () => {
    expect(
      serverModules(roots).map((file) => relative(repo, file)),
      'Forgotten: step 4 of "Adding a server function". A new "use server" module is a new set of public endpoints: add it to SERVER_ACTION_MODULES, or export the action from apps/web/src/app/actions.ts',
    ).toEqual(SERVER_ACTION_MODULES);
  });

  it('has no function-level "use server": every endpoint is an export of a listed module', () => {
    const inline = roots
      .flatMap(filesUnder)
      .flatMap((file) =>
        inlineServerDirectives(readFileSync(file, 'utf8')).map(
          (line) => `${relative(repo, file)}:${line}`,
        ),
      );
    expect(
      inline,
      'Forgotten: step 4 of "Adding a server function". An inline "use server" makes an endpoint no contract covers; define a server function and export it from apps/web/src/app/actions.ts',
    ).toEqual([]);
  });

  it.each(SERVER_ACTION_MODULES)(
    'every export of %s only delegates to its server function',
    (path) => {
      const exports = serverExports(readFileSync(join(repo, path), 'utf8'));
      expect(exports.length).toBeGreaterThan(0);
      expect(
        exports.filter(({ name, delegatesTo }) => delegatesTo !== name).map(({ name }) => name),
        'Forgotten: step 4 of "Adding a server function". An export of a "use server" module is `export async function <name>(…) { return serve(serverFunctions.<name>, fieldsOf(<param>)); }` (or the parameter itself) and nothing else',
      ).toEqual([]);
      for (const { name } of exports) expect(Object.keys(serverFunctions)).toContain(name);
    },
  );

  it('pins every server function and its policy', () => {
    const entries = Object.entries(serverFunctions);
    for (const [key, fn] of entries) {
      expect(
        isServerFunction(fn),
        `Forgotten: step 2 of "Adding a server function". "${key}" is not made by defineServerFunction`,
      ).toBe(true);
      expect(fn.name, `the key of serverFunctions is the function's name: ${key}`).toBe(key);
    }
    expect(
      Object.fromEntries(entries.map(([key, fn]) => [key, fn.policy.name])),
      'Forgotten: step 5 of "Adding a server function". Add the function and its policy to SERVER_FUNCTIONS; a public one says "public" there on purpose',
    ).toEqual(SERVER_FUNCTIONS);
  });
});
