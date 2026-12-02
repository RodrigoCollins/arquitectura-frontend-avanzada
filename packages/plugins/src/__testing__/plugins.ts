import { type Contribution, definePlugin } from '../define-plugin';
import './slots';

/** A plugin with one action that renders `<id> <path>`, at the given order. */
export const actionPlugin = (
  id: string,
  contribution: Partial<Contribution<'test.actions'>> = {},
) =>
  definePlugin({
    id,
    description: `The ${id} action.`,
    slots: { 'test.actions': { render: ({ path }) => `${id} ${path}`, ...contribution } },
  });
