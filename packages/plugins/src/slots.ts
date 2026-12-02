/**
 * The extension points of the host, by name. Empty here: the host declares its slots by module
 * augmentation (declaration merging), each one as `{ props, ...fields }`:
 *
 * ```ts
 * declare module '@afa/plugins' {
 *   interface Slots {
 *     'page.actions': { readonly props: { readonly path: string } };
 *     'sidebar.panels': { readonly props: PanelProps; readonly label: string };
 *   }
 * }
 * ```
 *
 * `props` is what the host passes to every contribution of the slot; any other field is one each
 * contribution must declare (a panel's `label`). A contribution to a slot that is not declared
 * here, or that reads props the slot does not pass, is a type error.
 */
// biome-ignore lint/suspicious/noEmptyInterface: augmented by the host; a type alias cannot merge.
export interface Slots {}

/**
 * What a contribution renders, augmented by the host: `{ readonly node: ReactNode }` for React.
 * The core never imports a UI library; without the augmentation a render returns `unknown`.
 */
// biome-ignore lint/suspicious/noEmptyInterface: augmented by the host; a type alias cannot merge.
export interface Register {}

export type SlotName = keyof Slots & string;

export type SlotProps<N extends SlotName> = Slots[N] extends { readonly props: infer P }
  ? P
  : never;

export type Rendered = Register extends { readonly node: infer N } ? N : unknown;
