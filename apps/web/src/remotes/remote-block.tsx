import { FALLBACK_TYPE, type FallbackBlock } from '@afa/registry';
import { cacheLife, cacheTag } from 'next/cache';
import { FallbackView } from '../page-builder/fallback-view';
import { reportFallback } from '../page-builder/report-fallback';
import { kindOf } from './kind-of';
import { pageFederation, remoteTag } from './remotes';

/**
 * One remote block's markup, from the remote's own view. Cached: loading a remote runs its code
 * (Module Federation's runtime reads the clock), which a prerender allows only in a cache scope,
 * and the entry is tagged `remote:<name>` so a release of the remote can expire it.
 *
 * The host calls the view itself, inside a `try`: a view that throws is a reported fallback. It
 * guards the view's own body; a component the view returns renders later, outside this guard.
 */
export async function RemoteBlockView({
  id,
  remote,
  type,
  props,
  raw,
  showFallbacks,
}: {
  id: string;
  remote: string;
  type: string;
  version: number;
  props: unknown;
  raw: unknown;
  showFallbacks: boolean;
}) {
  'use cache';
  cacheLife('max');
  cacheTag(remoteTag(remote));
  const { views } = await pageFederation();
  try {
    const View = views.get(type);
    if (View === undefined) throw new ReferenceError(`no view for ${type}`);
    return View({ props });
  } catch (error) {
    const fallback: FallbackBlock = {
      type: FALLBACK_TYPE,
      reason: {
        kind: 'remote-unavailable',
        type,
        remote,
        detail: `its view threw a ${kindOf(error)}`,
      },
      raw,
    };
    reportFallback(fallback);
    return showFallbacks ? <FallbackView id={id} fallback={fallback} /> : null;
  }
}
