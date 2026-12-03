import { viewOf } from '@afa/blocks-react';
import type { PluginHost } from '@afa/plugins';
import { FALLBACK_TYPE, type FallbackBlock, isRemoteBlock, type RemoteBlock } from '@afa/registry';
import { unstable_rethrow } from 'next/navigation';
import type { ReactNode } from 'react';
import { type SlotItem, slotItems } from '../plugin-host/slot-items';
import { RemoteBlockView } from '../remotes/remote-block';
import { BlockSelect } from '../workspace-view/block-select';
import { FallbackView } from './fallback-view';
import { loadBlockData } from './load-block';
import { type AppBlock, appViews, hasLoader } from './registry';
import { reportFallback } from './report-fallback';

function messageOf(error: unknown): string {
  try {
    return error instanceof Error ? String(error.message) : String(error);
  } catch {
    return 'unprintable thrown value';
  }
}

/**
 * The labelled section of one block: its type and id as a tag, then its toolbar, if any, and the
 * button that selects it in the workspace URL.
 */
function BlockFrame({
  id,
  tag,
  toolbar,
  children,
}: {
  id: string;
  tag: string;
  toolbar: readonly SlotItem<'block.toolbar'>[];
  children: ReactNode;
}) {
  return (
    <section className="block" aria-label={`Block ${id}`}>
      <span className="block__tag" aria-hidden="true">
        {tag} · block:{id}
      </span>
      {toolbar.length === 0 ? null : (
        <div className="block__toolbar" role="toolbar" aria-label={`Block ${id} tools`}>
          {toolbar.map(({ node }) => node)}
        </div>
      )}
      <BlockSelect id={id} />
      {children}
    </section>
  );
}

const FALLBACK_TAG = '~fallback';

/**
 * One block in its frame: its view, after its cached data when it has a loader. The page renders
 * each slot in its own Suspense boundary, so a slow loader delays its block and no other. The
 * frame is rendered here, after the data, so a block that renders nothing in production (a
 * fallback, a loader that threw) leaves no empty section behind. The `block.toolbar` plugins of
 * the page render in the frame; one that throws leaves the block as it is.
 */
export async function BlockSlot({
  id,
  block,
  raw,
  slug,
  preview,
  plugins,
  showFallbacks,
}: {
  id: string;
  block: AppBlock | RemoteBlock | FallbackBlock;
  /** The block as stored, before resolution: the `raw` of a fallback made here. */
  raw: unknown;
  slug: string;
  preview: boolean;
  /** The plugins the page enables. */
  plugins: PluginHost;
  showFallbacks: boolean;
}) {
  const toolbarOf = (type: string) =>
    slotItems(plugins, 'block.toolbar', { slug, id, type, preview }, { showFallbacks });
  const fallbackOf = async (fallback: FallbackBlock) =>
    showFallbacks ? (
      <BlockFrame id={id} tag={FALLBACK_TAG} toolbar={await toolbarOf(FALLBACK_TYPE)}>
        <FallbackView id={id} fallback={fallback} />
      </BlockFrame>
    ) : null;
  // A remote block first: its type is any string, so only `remote` tells it from a fallback.
  if (isRemoteBlock(block)) {
    return (
      <BlockFrame
        id={id}
        tag={`${block.type}@${block.version}`}
        toolbar={await toolbarOf(block.type)}
      >
        <RemoteBlockView id={id} {...block} raw={raw} showFallbacks={showFallbacks} />
      </BlockFrame>
    );
  }
  if (block.type === FALLBACK_TYPE) return fallbackOf(block);
  const tag = `${block.type}@${block.version}`;
  const View = viewOf(appViews, block.type);
  if (!hasLoader(block.type)) {
    return (
      <BlockFrame id={id} tag={tag} toolbar={await toolbarOf(block.type)}>
        <View props={block.props} />
      </BlockFrame>
    );
  }
  let data: unknown;
  try {
    data = await loadBlockData(id, block);
  } catch (error) {
    // Next.js signals prerendering and navigation by throwing: those must reach Next.js.
    unstable_rethrow(error);
    const fallback: FallbackBlock = {
      type: FALLBACK_TYPE,
      reason: {
        kind: 'threw',
        type: block.type,
        version: block.version,
        stage: 'load',
        message: messageOf(error),
      },
      raw,
    };
    reportFallback(fallback);
    return fallbackOf(fallback);
  }
  return (
    <BlockFrame id={id} tag={tag} toolbar={await toolbarOf(block.type)}>
      <View props={block.props} data={data} />
    </BlockFrame>
  );
}
