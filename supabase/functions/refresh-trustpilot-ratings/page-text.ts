// What a visitor reads on a page, with the links that stand in the same block as
// each part of it. Pure: no network, no Deno.
import { decodeEntities } from "../_shared/scrape/html.ts";

/** Elements that only style or link part of a line. Any other starts a block. */
const INLINE = new Set(
  "a abbr b bdi br button cite code em font i img input label mark picture q s small source span strong sub sup time u wbr".split(
    " ",
  ),
);
const VOID = new Set(
  "area base br col embed hr img input link meta source track wbr".split(" "),
);
const UNSEEN =
  /<!--[\s\S]*?-->|<(script|style|noscript|template|svg)\b[\s\S]*?<\/\1\s*>/gi;
const TAG = /<(\/?)([a-z][a-z0-9:-]*)((?:"[^"]*"|'[^']*'|[^"'>])*)>/gi;
const HREF = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;

interface Element {
  tag: string;
  parent: Element | null;
  href: string | null;
}

interface PageText {
  /** The words of the page, one space between them. */
  text: string;
  /**
   * The links in the smallest block that holds the whole of text[start, end):
   * the link the words are part of first, then the block's others.
   */
  linksWith(start: number, end: number): string[];
}

const blockOf = (element: Element | null): Element | null => {
  let at = element;
  while (at && INLINE.has(at.tag)) at = at.parent;
  return at;
};
const holds = (block: Element | null, element: Element | null): boolean => {
  for (let at = element; at; at = at.parent) if (at === block) return true;
  return block === null;
};

export function readPage(html: string): PageText {
  const source = html.replace(UNSEEN, " ");
  const links: Element[] = [];
  /** Where each run of text starts, and the element it stands in. */
  const runs: Array<{ at: number; inside: Element | null }> = [];
  let text = "";
  let open: Element | null = null;
  let from = 0;

  const say = (raw: string) => {
    const words = decodeEntities(raw).replace(/\s+/g, " ");
    // A tag parts two words, as it does on most pages between two elements.
    const part = ` ${words}`.replace(/^ +/, text.endsWith(" ") ? "" : " ");
    if (!part.trim()) return;
    runs.push({ at: text.length, inside: open });
    text += part;
  };
  const close = (tag: string, stopAt?: RegExp) => {
    for (let at = open; at; at = at.parent) {
      if (at.tag === tag) {
        open = at.parent;
        return;
      }
      if (stopAt?.test(at.tag)) return;
    }
  };

  for (const match of source.matchAll(TAG)) {
    say(source.slice(from, match.index));
    from = match.index + match[0].length;
    const tag = match[2]!.toLowerCase();
    if (match[1]) {
      close(tag);
      continue;
    }
    // Ends the page may leave out: a new item ends the last, a block a paragraph.
    if (tag === "li") close("li", /^[uo]l$/);
    if (!INLINE.has(tag) && blockOf(open)?.tag === "p") close("p");
    if (VOID.has(tag)) continue;
    const href = tag === "a" ? HREF.exec(match[3]!) : null;
    open = {
      tag,
      parent: open,
      href: href ? decodeEntities(href[1] ?? href[2] ?? href[3] ?? "") : null,
    };
    if (open.href) links.push(open);
    if (/\/\s*$/.test(match[3]!) && tag !== "a") open = open.parent;
  }
  say(source.slice(from));

  return {
    text,
    linksWith(start, end) {
      const inside = runs
        .filter(
          (run, i) => run.at < end && (runs[i + 1]?.at ?? text.length) > start,
        )
        .map((run) => run.inside);
      let block = blockOf(inside[0] ?? null);
      while (block && !inside.every((element) => holds(block, element)))
        block = blockOf(block.parent);
      return links
        .filter((link) => block !== null && holds(block, link))
        .sort(
          (a, b) => Number(holds(b, inside[0]!)) - Number(holds(a, inside[0]!)),
        )
        .map((link) => link.href!);
    },
  };
}
