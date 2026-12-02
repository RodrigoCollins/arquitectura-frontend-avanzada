import { type ReactNode, useId } from 'react';

export interface PopoverProps {
  /** The content of the button that opens the popover. */
  readonly trigger: ReactNode;
  /** The trigger's accessible name, when its content does not say enough (`Share` of what?). */
  readonly triggerLabel?: string;
  /** The heading of the popover; it names the dialog. */
  readonly title: ReactNode;
  readonly closeLabel?: string;
  /** Headless: no style of its own, only the class names the app gives each part. */
  readonly classNames?: {
    readonly trigger?: string;
    readonly panel?: string;
    readonly title?: string;
    readonly close?: string;
  };
  readonly children: ReactNode;
}

/**
 * A popover with no JavaScript: the HTML `popover` attribute and `popovertarget` give the opening,
 * the closing (Escape, a click outside, the close button), the top layer, the focus order and the
 * relation between trigger and popover that assistive technology reads. The trigger is also the
 * popover's implicit anchor, so the app positions it in CSS with `position-area`, and needs no
 * `anchor-name` either. A Server Component: it renders on the server and ships no code.
 */
export function Popover({
  trigger,
  triggerLabel,
  title,
  closeLabel = 'Close',
  classNames = {},
  children,
}: PopoverProps) {
  const id = useId();
  const panelId = `${id}popover`;
  const titleId = `${id}title`;
  return (
    <>
      <button
        type="button"
        popoverTarget={panelId}
        className={classNames.trigger}
        aria-label={triggerLabel}
      >
        {trigger}
      </button>
      <div
        id={panelId}
        popover="auto"
        role="dialog"
        aria-labelledby={titleId}
        className={classNames.panel}
      >
        <h2 id={titleId} className={classNames.title}>
          {title}
        </h2>
        {children}
        <button
          type="button"
          popoverTarget={panelId}
          popoverTargetAction="hide"
          className={classNames.close}
        >
          {closeLabel}
        </button>
      </div>
    </>
  );
}
