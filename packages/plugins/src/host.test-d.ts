import { describe, expectTypeOf, it } from 'vitest';
import { createPluginHost, type SlotOutcome } from '.';
import { actionPlugin } from './__testing__/plugins';

describe('createPluginHost types', () => {
  const host = createPluginHost([actionPlugin('share'), actionPlugin('copy')]);

  it('renders a slot with the props it declares, and only those', () => {
    expectTypeOf(host.render('test.actions', { path: '/a' })).resolves.toEqualTypeOf<
      readonly SlotOutcome<'test.actions'>[]
    >();
    // @ts-expect-error test.actions passes { path }
    host.render('test.actions', { count: 1 });
    // @ts-expect-error 'test.footer' is not a declared slot
    host.render('test.footer', { path: '/a' });
  });

  it('gives a panel outcome the label its slot asks for', () => {
    expectTypeOf<SlotOutcome<'test.panels'>['contribution']['label']>().toEqualTypeOf<string>();
  });
});
