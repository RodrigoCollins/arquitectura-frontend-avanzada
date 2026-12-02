import { viewOf } from '@afa/blocks-react';
import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import { unstable_rethrow } from 'next/navigation';
import type { ReactNode } from 'react';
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

/** The labelled section of one block, with its type and id as a tag. */
function BlockFrame({ id, tag, children }: { id: string; tag: string; children: ReactNode }) {
  return (
    <section className="block" aria-label={`Block ${id}`}>
      <span className="block__tag" aria-hidden="true">
        {tag} · block:{id}
      </span>
      {children}
    </section>
  );
}

const FALLBACK_TAG = '~fallback';

/**
 * One block in its frame: its view, after its cached data when it has a loader. The page renders
 * each slot in its own Suspense boundary, so a slow loader delays its block and no other. The
 * frame is rendered here, after the data, so a block that renders nothing in production (a
 * fallback, a loader that threw) leaves no empty section behind.
 */
export async function BlockSlot({
  id,
  block,
  raw,
  showFallbacks,
}: {
  id: string;
  block: AppBlock | FallbackBlock;
  /** The block as stored, before resolution: the `raw` of a fallback made here. */
  raw: unknown;
  showFallbacks: boolean;
}) {
  const fallbackOf = (fallback: FallbackBlock) =>
    showFallbacks ? (
      <BlockFrame id={id} tag={FALLBACK_TAG}>
        <FallbackView id={id} fallback={fallback} />
      </BlockFrame>
    ) : null;
  if (block.type === FALLBACK_TYPE) return fallbackOf(block);
  const tag = `${block.type}@${block.version}`;
  const View = viewOf(appViews, block.type);
  if (!hasLoader(block.type)) {
    return (
      <BlockFrame id={id} tag={tag}>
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
    <BlockFrame id={id} tag={tag}>
      <View props={block.props} data={data} />
    </BlockFrame>
  );
}
