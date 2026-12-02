import { FALLBACK_TYPE } from '@afa/registry';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { BlockSlot } from './block-slot';
import { getPage } from './get-page';
import { planPage } from './plan-page';
import { appRegistry } from './registry';

const SHOW_FALLBACKS = process.env.NODE_ENV !== 'production';

/**
 * Renders a stored page: resolves it through the registry (validation, migration, fallback),
 * then gives every block its own Suspense boundary. Blocks load in parallel; each streams in as
 * soon as its own data is ready, or comes from the cache with the static shell.
 */
export async function PageRenderer({ slug }: { slug: string }) {
  const page = await getPage(slug);
  if (page === null) notFound();
  const resolved = await appRegistry.resolvePage({ blocks: page.blocks.map(({ block }) => block) });
  // The adapter always returns an array of blocks, so a malformed page cannot happen here.
  const blocks = resolved.ok ? resolved.value.blocks : [];
  return (
    <article className="page">
      <header className="page__header">
        <h1 className="page__title">{page.title}</h1>
      </header>
      {planPage(page.blocks, blocks, { showFallbacks: SHOW_FALLBACKS }).map(({ id, block }) => (
        <section key={id} className="block" aria-label={`Block ${id}`}>
          <span className="block__tag" aria-hidden="true">
            {block.type === FALLBACK_TYPE ? '~fallback' : `${block.type}@${block.version}`} · block:
            {id}
          </span>
          <Suspense
            fallback={
              <div className="block-skeleton" aria-busy="true">
                Loading block:{id}
              </div>
            }
          >
            <BlockSlot id={id} block={block} showFallbacks={SHOW_FALLBACKS} />
          </Suspense>
        </section>
      ))}
    </article>
  );
}
