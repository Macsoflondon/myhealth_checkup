import type { Page } from "@playwright/test";

/**
 * The matching elements that a box around them, or the screen, cuts off.
 *
 * Asking whether the page scrolls sideways finds nothing here: styles.css
 * gives html and body `overflow-x: clip`, so what sticks out is cut off and
 * the page never scrolls. An element counts with its words, which can run out
 * of its own box.
 */
export async function cutOff(page: Page, selector: string, text: RegExp) {
  return page.locator(selector).evaluateAll((all, source) => {
    const wanted = new RegExp(source, "i");
    const seen = all.filter(
      (el) =>
        wanted.test((el.textContent ?? "").trim()) &&
        el.getClientRects().length > 0,
    );
    const cut = seen.filter((el) => {
      const words = document.createRange();
      words.selectNodeContents(el);
      const boxes = [el.getBoundingClientRect(), ...words.getClientRects()];
      const left = Math.min(...boxes.map((box) => box.left));
      const right = Math.max(...boxes.map((box) => box.right));
      if (left < -1 || right > window.innerWidth + 1) return true;
      for (let up = el.parentElement; up; up = up.parentElement) {
        if (getComputedStyle(up).overflowX === "visible") continue;
        const edge = up.getBoundingClientRect();
        if (left < edge.left - 1 || right > edge.right + 1) return true;
      }
      return false;
    });
    return {
      seen: seen.length,
      cut: cut.map((el) => (el.textContent ?? "").trim()),
    };
  }, text.source);
}
