import { definePlugin, type Rendered, type SlotName, type SlotProps } from '@afa/plugins';
import type { ReactNode } from 'react';
import { describe, expectTypeOf, it } from 'vitest';
import type { BlockToolbarProps } from './slots';

/** Checked by `npm run typecheck` (tsc over apps/web), where the app's augmentation applies. */
describe('the slots of the page builder', () => {
  it('are the three the host declares', () => {
    expectTypeOf<SlotName>().toEqualTypeOf<'page.actions' | 'block.toolbar' | 'sidebar.panels'>();
    expectTypeOf<SlotProps<'block.toolbar'>>().toEqualTypeOf<BlockToolbarProps>();
    expectTypeOf<Rendered>().toEqualTypeOf<ReactNode>();
  });

  it('reject a contribution to a slot the host does not declare', () => {
    definePlugin({
      id: 'footer-links',
      description: 'Links in the footer.',
      // @ts-expect-error the page builder has no footer slot
      slots: { 'page.footer': { render: () => null } },
    });
  });

  it('reject a toolbar button that reads props of a page action', () => {
    definePlugin({
      id: 'copy-path',
      description: 'Copies the path.',
      // @ts-expect-error block.toolbar passes no path
      slots: { 'block.toolbar': { render: ({ path }) => path } },
    });
  });

  it('reject a sidebar panel without the label of its tab', () => {
    definePlugin({
      id: 'stats',
      description: 'Stats.',
      // @ts-expect-error a sidebar panel needs a label
      slots: { 'sidebar.panels': { render: ({ blocks }) => blocks.length } },
    });
  });
});
