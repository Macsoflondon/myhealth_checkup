import { useRef } from "react";

type AutoFocus = ((event: Event) => void) | undefined;

/**
 * Puts the keyboard back on the control a dialog was opened from. Radix returns
 * it to the dialog's own trigger only. A dialog opened from code has none, so
 * closing it dropped the focus to the top of the page, and one with a trigger
 * and a second way in returned to the wrong button.
 */
export function useReturnFocus(onOpen: AutoFocus, onClose: AutoFocus) {
  const opener = useRef<Element | null>(null);
  return {
    // Called before the focus moves into the dialog.
    onOpenAutoFocus: (event: Event) => {
      opener.current = document.activeElement;
      onOpen?.(event);
    },
    onCloseAutoFocus: (event: Event) => {
      onClose?.(event);
      const from = opener.current;
      if (event.defaultPrevented || !(from instanceof HTMLElement)) return;
      if (!from.isConnected || from === document.body) return;
      event.preventDefault();
      from.focus();
    },
  };
}
