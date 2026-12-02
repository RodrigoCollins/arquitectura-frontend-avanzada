import 'server-only';
import { blockTag, type CacheLifeProfile, loadPlanOf } from '@afa/registry';
import { cacheLife, cacheTag } from 'next/cache';
import { type AppBlock, type AppRegistry, appRegistry, loadContext } from './registry';

/**
 * `cacheLife` has one overload per profile name, so a union of names does not type-check: the
 * switch picks the overload, and `never` makes a new profile a type error here.
 */
function applyLife(life: CacheLifeProfile): void {
  switch (life) {
    case 'seconds':
      cacheLife('seconds');
      return;
    case 'minutes':
      cacheLife('minutes');
      return;
    case 'hours':
      cacheLife('hours');
      return;
    case 'days':
      cacheLife('days');
      return;
    case 'weeks':
      cacheLife('weeks');
      return;
    case 'max':
      cacheLife('max');
      return;
    default: {
      const unknown: never = life;
      throw new Error(`Unknown cache life ${String(unknown)}`);
    }
  }
}

/**
 * The cached data of one block instance. The cache key is this function, the id and the props;
 * the tags are `block:<id>` and the tags the block declares, so a preview publish (by block) or a
 * catalog change (by product) expires this entry and no other block's.
 *
 * A loader that throws rejects here and nothing is stored: the slot renders a fallback and the
 * next request tries again.
 */
export async function loadBlockData(id: string, block: AppBlock): Promise<unknown> {
  'use cache';
  const plan = loadPlanOf<AppRegistry['definitions'][number], typeof loadContext>(
    appRegistry,
    block,
    id,
  );
  if (plan === null) {
    cacheLife('max');
    cacheTag(blockTag(id));
    return null;
  }
  applyLife(plan.life);
  cacheTag(...plan.tags);
  return plan.run(loadContext);
}
