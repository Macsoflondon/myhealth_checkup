import { useEffect } from "react";

/** Parts of a table a screen reader has no name for. */
const PASSED_OVER = "tr, tbody, thead, td, th";

/**
 * Keeps the keyboard where the admin was working when the control they used
 * leaves the page: Acknowledge goes once its alert is seen, a row goes once it
 * is resolved, "Show older" goes at the last row. The browser would send the
 * focus to the top of the page. This sends it to the nearest part of the page
 * that held the control and is still there.
 */
export function useFocusRescue(): void {
  useEffect(() => {
    let held: Element[] = [];
    const remember = (event: FocusEvent) => {
      const target = event.target;
      if (!(target instanceof Element)) return;
      // A dialog gives the focus back by itself.
      if (target.closest('[role="dialog"], [role="alertdialog"]')) return;
      held = [];
      const main = target.closest("main");
      if (!main) return;
      for (let at: Element | null = target; at; at = at.parentElement) {
        held.push(at);
        if (at === main) break;
      }
    };
    // The admin left it, for example with a click beside it. A control that is
    // taken off the page, or another window in front, is not that.
    const forget = ({ target }: FocusEvent) =>
      queueMicrotask(() => {
        if (
          target === held[0] &&
          held[0].isConnected &&
          document.activeElement === document.body
        )
          held = [];
      });
    const rescue = () => {
      const [control, ...around] = held;
      if (!control || control.isConnected) return;
      if (document.activeElement && document.activeElement !== document.body)
        return;
      const home = around.find(
        (element) => element.isConnected && !element.matches(PASSED_OVER),
      );
      held = [];
      if (!(home instanceof HTMLElement)) return;
      if (!home.hasAttribute("tabindex")) home.tabIndex = -1;
      home.style.outline = "none";
      home.focus({ preventScroll: true });
    };
    document.addEventListener("focusin", remember);
    document.addEventListener("focusout", forget);
    const watch = new MutationObserver(rescue);
    watch.observe(document.body, { childList: true, subtree: true });
    return () => {
      document.removeEventListener("focusin", remember);
      document.removeEventListener("focusout", forget);
      watch.disconnect();
    };
  }, []);
}
