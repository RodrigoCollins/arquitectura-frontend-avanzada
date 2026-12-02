import { describe, expectTypeOf, it } from 'vitest';
import { type Contribution, definePlugin, type Plugin } from '.';
import './__testing__/slots';

describe('definePlugin types', () => {
  it('keeps the literal id', () => {
    const plugin = definePlugin({
      id: 'share',
      description: 'Share.',
      slots: { 'test.actions': { render: ({ path }) => path } },
    });
    expectTypeOf(plugin).toEqualTypeOf<Plugin<'share'>>();
  });

  it('types render with the props of its slot', () => {
    expectTypeOf<Parameters<Contribution<'test.panels'>['render']>[0]>().toEqualTypeOf<{
      readonly count: number;
    }>();
  });

  it('rejects a slot the host does not declare', () => {
    definePlugin({
      id: 'x',
      description: 'x',
      // @ts-expect-error 'test.footer' is not a declared slot
      slots: { 'test.footer': { render: () => 'x' } },
    });
  });

  it('rejects reading props the slot does not pass', () => {
    definePlugin({
      id: 'x',
      description: 'x',
      // @ts-expect-error test.actions passes { path }, not { slug }
      slots: { 'test.actions': { render: ({ slug }) => slug } },
    });
  });

  it('rejects a render typed for other props', () => {
    definePlugin({
      id: 'x',
      description: 'x',
      slots: {
        // @ts-expect-error count is a number in test.panels
        'test.panels': { label: 'Count', render: (props: { count: string }) => props.count },
      },
    });
  });

  it('requires the fields the slot asks for', () => {
    definePlugin({
      id: 'x',
      description: 'x',
      // @ts-expect-error a test.panels contribution needs its label
      slots: { 'test.panels': { render: ({ count }) => String(count) } },
    });
  });

  it('rejects a render that returns something the host cannot render', () => {
    definePlugin({
      id: 'x',
      description: 'x',
      // @ts-expect-error the test host renders strings
      slots: { 'test.actions': { render: () => 42 } },
    });
  });

  it('types when with the props of its slot', () => {
    definePlugin({
      id: 'x',
      description: 'x',
      slots: {
        'test.panels': {
          label: 'Many',
          when: ({ count }) => count > 1,
          render: ({ count }) => `${count}`,
        },
      },
    });
  });
});
