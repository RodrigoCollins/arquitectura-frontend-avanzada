import { viewOf } from '@afa/blocks-react';
import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import { unstable_rethrow } from 'next/navigation';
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
 * One block: its view, after its cached data when it has a loader. The page renders each slot in
 * its own Suspense boundary, so a slow loader delays its block and no other.
 */
export async function BlockSlot({
  id,
  block,
  showFallbacks,
}: {
  id: string;
  block: AppBlock | FallbackBlock;
  showFallbacks: boolean;
}) {
  if (block.type === FALLBACK_TYPE) {
    return showFallbacks ? <FallbackView id={id} fallback={block} /> : null;
  }
  const View = viewOf(appViews, block.type);
  if (!hasLoader(block.type)) return <View props={block.props} />;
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
      raw: block,
    };
    reportFallback(fallback);
    return showFallbacks ? <FallbackView id={id} fallback={fallback} /> : null;
  }
  return <View props={block.props} data={data} />;
}
