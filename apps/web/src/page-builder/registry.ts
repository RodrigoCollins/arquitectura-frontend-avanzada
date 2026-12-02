import 'server-only';
import { exampleViews } from '@afa/blocks-react';
import { createRegistry, type LoadContext, type ResolvedBlock } from '@afa/registry';
import { exampleRegistry } from '@afa/registry/blocks';
import { catalog } from '../catalog/catalog';
import { reportFallback } from './report-fallback';

/** The composition root of the page builder: the blocks, their views and their ports. */
export const appRegistry = createRegistry(exampleRegistry.definitions, {
  onFallback: reportFallback,
});

export type AppRegistry = typeof appRegistry;
export type AppBlock = ResolvedBlock<AppRegistry>;

/** Every port a loader of the registry needs. A new one is a type error here until supplied. */
export const loadContext: LoadContext<AppRegistry> = { catalog };

export const appViews = exampleViews;

/** Whether the block of this type loads data (and so needs a cached load before it renders). */
export function hasLoader(type: AppBlock['type']): boolean {
  return appRegistry.definitions.some((definition) => definition.type === type && definition.load);
}
