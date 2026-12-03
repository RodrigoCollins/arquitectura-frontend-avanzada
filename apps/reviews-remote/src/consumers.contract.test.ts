import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type ConsumerPact, consumerPactContract } from '@afa/registry/testing';
import { describe, expect, it } from 'vitest';
import * as exposed from './blocks-v1';

/**
 * The provider's side of the consumer-driven contracts: every consumer of ./blocks-v1 keeps a
 * pact in `consumers/` (what it stores, and where), and each release of this remote reads all of
 * them here, in this remote's own CI. A change that breaks a stored block fails before it ships,
 * naming the consumer and the page; the host's CI would only see it after the release.
 */
const folder = join(import.meta.dirname, '..', 'consumers');
const pacts = readdirSync(folder)
  .filter((file) => file.endsWith('.pact.json'))
  .sort()
  .map((file): ConsumerPact => JSON.parse(readFileSync(join(folder, file), 'utf8')));

describe('the consumers of ./blocks-v1', () => {
  it('keeps a pact for each consumer it knows of, each of the module this test verifies', () => {
    expect(pacts.map(({ consumer, provider, expose }) => [consumer, provider, expose])).toEqual([
      ['@afa/web', 'reviews', './blocks-v1'],
    ]);
  });
});

for (const pact of pacts) consumerPactContract(pact, exposed);
