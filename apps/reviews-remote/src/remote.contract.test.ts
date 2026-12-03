import { admitRemoteBlocks } from '@afa/registry';
import { blockContract } from '@afa/registry/testing';
import { describe, expect, it } from 'vitest';
import { EXAMPLES } from './__testing__/examples';
import * as exposed from './blocks-v1';

/**
 * The contract of ./blocks-v1, run in the remote's own CI: what the host will check when it
 * loads the remote fails here first, before a release reaches any page.
 */
describe('the ./blocks-v1 module of the reviews remote', () => {
  it('passes the host admission: its namespace, a description, no loader, no type twice', () => {
    const admitted = admitRemoteBlocks('reviews', exposed, []);
    expect(admitted.ok ? [] : admitted.error).toEqual([]);
  });

  it('has a view for every block, and none for a block it does not expose', () => {
    expect(Object.keys(exposed.views).sort()).toEqual(
      exposed.blocks.map(({ type }) => type).sort(),
    );
    for (const view of Object.values(exposed.views)) expect(typeof view).toBe('function');
  });

  it('has examples for every block it exposes', () => {
    expect(
      Object.keys(EXAMPLES).sort(),
      'Forgotten: step 3 of "Adding a remote block". Add its examples to EXAMPLES in src/__testing__/examples.ts',
    ).toEqual(exposed.blocks.map(({ type }) => type).sort());
  });
});

for (const block of exposed.blocks) {
  const examples = EXAMPLES[block.type];
  if (examples !== undefined) blockContract(block, examples);
}
