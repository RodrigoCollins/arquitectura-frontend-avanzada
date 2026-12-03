import type { ReactNode } from 'react';
import { reviewsSummary } from './blocks/reviews-summary';
import { ReviewsSummaryView } from './blocks/reviews-summary/view';

/**
 * The module the remote exposes as `./blocks-v1`: version 1 of the contract between this remote
 * and the host. A change the host cannot read is a new expose (`./blocks-v2`) served beside this
 * one until the host moves, never an edit of this one.
 */
export const blocks = [reviewsSummary] as const;

/** One Server Component per block type. The host renders it with the props the block resolved. */
export const views: Readonly<Record<string, (input: { props: never }) => ReactNode>> = {
  'reviews-summary': ReviewsSummaryView,
};
