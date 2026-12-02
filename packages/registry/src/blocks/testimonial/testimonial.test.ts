import { describe, expect, it } from 'vitest';
import { exampleRegistry } from '..';
import { testimonial } from '.';

describe('testimonial', () => {
  it('migrates v1 (author as a string) to v2 (author as an object)', async () => {
    await expect(
      exampleRegistry.resolveBlock({
        type: 'testimonial',
        version: 1,
        props: { quote: 'Cut our build time in half.', author: 'Dana' },
      }),
    ).resolves.toEqual({
      ok: true,
      value: {
        type: 'testimonial',
        version: 2,
        props: { quote: 'Cut our build time in half.', author: { name: 'Dana' } },
      },
      migratedFrom: 1,
    });
  });

  it('validates v1 with the v1 schema before migrating', async () => {
    await expect(
      exampleRegistry.resolveBlock({
        type: 'testimonial',
        version: 1,
        props: { quote: 'Hi', author: { name: 'Dana' } },
      }),
    ).resolves.toMatchObject({
      ok: false,
      error: { reason: { kind: 'invalid-props', version: 1 } },
    });
  });

  it('renders the role when there is one', () => {
    expect(testimonial.component?.({ quote: 'Fast.', author: { name: 'Dana', role: 'CTO' } })).toBe(
      '"Fast." (Dana, CTO)',
    );
  });
});
