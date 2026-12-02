import fc from 'fast-check';
import { describe, expect, it } from 'vitest';
import { createPluginHost } from '.';
import { actionPlugin } from './__testing__/plugins';

const plugins = fc
  .uniqueArray(fc.stringMatching(/^[a-z][a-z0-9]{0,6}$/), { minLength: 1, maxLength: 8 })
  .chain((ids) =>
    fc.tuple(
      fc.constant(ids),
      fc.array(fc.integer({ min: -3, max: 3 }), { minLength: ids.length, maxLength: ids.length }),
    ),
  )
  .map(([ids, orders]) => ids.map((id, index) => actionPlugin(id, { order: orders[index] ?? 0 })));

describe('slot order (property)', () => {
  it('does not depend on the order the plugins are enabled in', () => {
    fc.assert(
      fc.property(
        plugins.chain((list) =>
          fc.tuple(fc.constant(list), fc.shuffledSubarray(list, { minLength: list.length })),
        ),
        ([given, shuffled]) => {
          const ids = (list: typeof given) =>
            createPluginHost(list)
              .contributionsTo('test.actions')
              .map(({ plugin }) => plugin);
          expect(ids(shuffled)).toEqual(ids(given));
        },
      ),
    );
  });

  it('never puts a higher order before a lower one', () => {
    fc.assert(
      fc.property(plugins, (list) => {
        const orders = createPluginHost(list)
          .contributionsTo('test.actions')
          .map(({ contribution }) => contribution.order ?? 0);
        expect(orders).toEqual([...orders].sort((a, b) => a - b));
      }),
    );
  });
});
