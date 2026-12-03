import type { ConsumerPact } from '@afa/registry/testing';

/** The stored pages, as `content/pages.json` holds them: a block's published and draft version. */
type StoredPages = Readonly<
  Record<
    string,
    {
      readonly blocks: readonly {
        readonly id: string;
        readonly published: { readonly type: string } | null;
        readonly draft: { readonly type: string } | null;
      }[];
    }
  >
>;

/**
 * The consumer's side of a pact: every block the content stores in a remote's namespace, where
 * it stores it. `remote-content.contract.test.ts` holds the pact the remote keeps
 * (`apps/reviews-remote/consumers/web.pact.json`) equal to this.
 */
export function pactOf(
  pages: StoredPages,
  names: Pick<ConsumerPact, 'consumer' | 'provider' | 'expose'>,
): ConsumerPact {
  const blocks = Object.entries(pages).flatMap(([slug, page]) =>
    page.blocks.flatMap(({ id, published, draft }) =>
      (
        [
          ['published', published],
          ['draft', draft],
        ] as const
      ).flatMap(([version, block]) =>
        block?.type.startsWith(`${names.provider}-`)
          ? [{ at: `${slug}/${id}/${version}`, block }]
          : [],
      ),
    ),
  );
  return { ...names, blocks };
}
