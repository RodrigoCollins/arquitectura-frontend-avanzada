import type { PluginHost } from '@afa/plugins';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { PanelTabs } from '../plugin-host/panel-tabs';
import { slotItems } from '../plugin-host/slot-items';
import { isPreview } from '../preview/is-preview';
import { WorkspaceViewProvider } from '../workspace-view/workspace-view';
import { BlockSlot } from './block-slot';
import { getPage } from './get-page';
import { planPage } from './plan-page';
import { resolveStoredBlocks } from './resolve-page';

const SHOW_FALLBACKS = process.env.NODE_ENV !== 'production';

/**
 * Renders a stored page: resolves it through the registry federated with its remotes
 * (validation, migration, fallback),
 * then gives every block its own Suspense boundary (the block renders its own frame). Blocks load
 * in parallel; each streams in as soon as its own data is ready, or comes from the cache with the
 * static shell. The page's plugins fill three slots: the header's actions, each block's toolbar
 * and the sidebar's tabs. The route decides which plugins those are, by what it passes here.
 */
export async function PageRenderer({
  slug,
  path,
  plugins,
}: {
  slug: string;
  /** The route of the page on this site, for the plugins that link to it. */
  path: string;
  plugins: PluginHost;
}) {
  const page = await getPage(slug);
  if (page === null) notFound();
  const [resolved, preview] = await Promise.all([
    resolveStoredBlocks(page.blocks.map(({ block }) => block)),
    isPreview(),
  ]);
  // The adapter always returns an array of blocks, so a malformed page cannot happen here.
  const blocks = planPage(page.blocks, resolved.ok ? resolved.value.blocks : [], {
    showFallbacks: SHOW_FALLBACKS,
  });
  const options = { showFallbacks: SHOW_FALLBACKS };
  const [actions, panels] = await Promise.all([
    slotItems(plugins, 'page.actions', { slug, title: page.title, path }, options),
    slotItems(
      plugins,
      'sidebar.panels',
      { slug, blocks: blocks.map(({ id, block }) => ({ id, type: block.type })) },
      options,
    ),
  ]);
  return (
    // The view a link opens (panel, selected blocks) is read in the browser: the page stays static.
    <WorkspaceViewProvider>
      <div className="workspace">
        <article className="page">
          <header className="page__header">
            <h1 className="page__title">{page.title}</h1>
            {actions.length === 0 ? null : (
              <div className="page__actions">{actions.map(({ node }) => node)}</div>
            )}
          </header>
          {blocks.map(({ id, block, raw }) => (
            <Suspense
              key={id}
              fallback={
                <div className="block-skeleton" aria-busy="true">
                  Loading block:{id}
                </div>
              }
            >
              <BlockSlot
                id={id}
                block={block}
                raw={raw}
                slug={slug}
                preview={preview}
                plugins={plugins}
                showFallbacks={SHOW_FALLBACKS}
              />
            </Suspense>
          ))}
        </article>
        {panels.length === 0 ? null : (
          <aside className="sidebar" aria-label="Page tools">
            <PanelTabs
              label="Page tools"
              panels={panels.map(({ plugin, contribution, node }) => ({
                key: plugin,
                label: contribution.label,
                content: node,
              }))}
            />
          </aside>
        )}
      </div>
    </WorkspaceViewProvider>
  );
}
