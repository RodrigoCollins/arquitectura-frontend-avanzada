import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { federateRegistry, isRemoteBlock } from '@afa/registry';
import { afterAll, describe, expect, it } from 'vitest';
import { buildRemote } from '../../../../tooling/remote-build';
import seed from '../content/pages.json';
import { appRegistry } from '../page-builder/registry';
import { pactOf } from './__testing__/pact';
import { composeRemotes } from './compose';
import { blocksContract, hostShared } from './host-shared';
import { loadRemote } from './load-remote';

/**
 * The consumer's side of the contract: the blocks the host's content stores in a remote's
 * namespace resolve with the remote as it builds today, and each one has a view. A release of
 * the remote that drops a field the content uses fails here, in the host's CI, by block id.
 */
const built = await buildRemote(join(import.meta.dirname, '../../../reviews-remote'));
afterAll(() => built.remove());

const host = { shared: hostShared, contract: blocksContract, timeoutMs: 5_000 };
const composed = composeRemotes(appRegistry.types, [
  { name: 'reviews', loaded: await loadRemote('reviews', built.dir, host) },
]);
const registry = federateRegistry(appRegistry, composed.registrations);

const stored = Object.entries(seed.pages).flatMap(([slug, page]) =>
  page.blocks.flatMap(({ id, published, draft }) =>
    [published, draft].flatMap((block) =>
      block !== null && registry.remoteOf(block.type) !== null
        ? [{ at: `${slug}/${id}`, block }]
        : [],
    ),
  ),
);

describe('the content of the remote namespaces', () => {
  it('loads every remote the page builder declares', () => {
    expect(composed.unavailable).toEqual([]);
  });

  it('holds blocks of a remote: the contract has a consumer', () => {
    expect(stored.length).toBeGreaterThan(0);
  });

  it('keeps its pact in the remote equal to what it stores: the remote verifies it in its CI', () => {
    const file = join(import.meta.dirname, '../../../reviews-remote/consumers/web.pact.json');
    const pact = pactOf(
      seed.pages,
      { consumer: '@afa/web', provider: 'reviews', expose: './blocks-v1' },
      (type) => registry.remoteOf(type) === 'reviews',
    );
    expect(
      JSON.parse(readFileSync(file, 'utf8')),
      `Forgotten: step 3 of "Adding a remote". Write the pact the content holds to apps/reviews-remote/consumers/web.pact.json:\n${JSON.stringify(pact, null, 2)}\n`,
    ).toEqual(pact);
  });

  it.each(stored.map(({ at, block }) => [at, block] as const))(
    '%s resolves with the remote as built, and has a view',
    async (_, block) => {
      const result = await registry.resolveBlock(block);
      expect(result.ok ? null : result.error.reason).toBeNull();
      if (result.ok && isRemoteBlock(result.value)) {
        expect(composed.views.has(result.value.type)).toBe(true);
      }
    },
  );
});
