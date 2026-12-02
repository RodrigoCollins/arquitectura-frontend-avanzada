import type { FallbackBlock } from '@afa/registry';

/** What a block that could not render shows in development: why, never the raw input. */
export function FallbackView({ id, fallback }: { id: string; fallback: FallbackBlock }) {
  const { reason } = fallback;
  const what = 'type' in reason ? `${reason.kind}: ${reason.type}` : reason.kind;
  return (
    <aside className="block-fallback" role="note" aria-label={`Block ${id} could not render`}>
      <span className="block-fallback__label">~fallback</span> block:{id} ({what}). Only visible in
      development; production renders nothing here.
    </aside>
  );
}
