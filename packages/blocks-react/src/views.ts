import type {
  AnyBlockDefinition,
  DefinitionsOf,
  HasDefinitions,
  HasLoader,
  LoadedDataOf,
  Props,
} from '@afa/registry';
import type { ReactNode } from 'react';

/** What a view renders from: the validated props, and the loaded data when the block loads any. */
export type ViewInput<D extends AnyBlockDefinition> =
  HasLoader<D> extends true
    ? { readonly props: Props<D['schema']>; readonly data: LoadedDataOf<D> }
    : { readonly props: Props<D['schema']> };

/** A Server Component for one block type. Async is allowed; interactivity goes in an island. */
export type BlockView<D extends AnyBlockDefinition> = (
  input: ViewInput<D>,
) => ReactNode | Promise<ReactNode>;

/**
 * One view per registered type, keyed by type: a registered block without a view is a type error
 * at the object literal, and a view for a type the registry does not know is one too.
 */
export type BlockViews<R extends HasDefinitions> = {
  readonly [D in DefinitionsOf<R> as D['type']]: BlockView<D>;
};

/** The view of a type with its input erased, for the renderer that dispatches on `block.type`. */
export type ErasedView = (input: {
  readonly props: unknown;
  readonly data?: unknown;
}) => ReactNode | Promise<ReactNode>;

/**
 * Looks up the view of a resolved block. `views[type]` is typed per type, but the renderer holds a
 * union of blocks, and TypeScript cannot correlate a union key with its value: this is the one
 * place where the view is widened, sound because `BlockViews` pairs each type with its own view.
 */
export function viewOf<R extends HasDefinitions>(
  views: BlockViews<R>,
  type: DefinitionsOf<R>['type'],
): ErasedView {
  return (views as Readonly<Record<string, ErasedView>>)[type] as ErasedView;
}
