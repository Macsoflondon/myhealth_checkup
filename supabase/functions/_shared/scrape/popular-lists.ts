// Which tests a provider itself presents as its best sellers, read from the
// provider's own page. The order of the handles is the provider's order.
//
// A provider with no best-seller list of its own is not here, and none of its
// tests carries a "Most popular" label: rankings are never invented.
//
// Only product handles are read. Prices, links, pictures and descriptions on
// these pages are never used, because a listing page can show a different
// price from the product page (Lola's shows its subscription price).
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.

/** The site shows five popular tests per provider. */
export const MAX_POPULAR_PER_PROVIDER = 5;

export interface PopularSource {
  providerId: string;
  /** What a person calls it: the run's failure is emailed to the owner. */
  name: string;
  /** The page that carries the provider's own list. Allowed by its robots.txt. */
  url: string;
  /** Shopify shops refuse server addresses, so those pages go through Firecrawl. */
  via: "direct" | "firecrawl";
  read: (html: string) => PopularReading;
}

/**
 * "listed": the provider's list was found, in order.
 * "none": the page was read and marks nothing as a best seller.
 * "unreadable": the page is not the one expected, so nothing can be concluded.
 */
export type PopularReading =
  | { state: "listed"; handles: string[] }
  | { state: "none" }
  | { state: "unreadable"; reason: string };

const HANDLE = "[a-z0-9][a-z0-9._-]*";

/** The product handle in a provider product URL, or null. */
export function productHandle(url: string | null | undefined): string | null {
  const match = new RegExp(`/products/(${HANDLE})`, "i").exec(url ?? "");
  return match?.[1]?.toLowerCase() ?? null;
}

// A looping carousel puts copies of its last slides before the first one, so
// a page read after its scripts have run would start in the middle.
const CLONED_SLIDE = /(?:^|\s)(?:swiper-slide-duplicate|slick-cloned)(?:\s|$)/i;

function uniqueHandles(html: string): string[] {
  const handles = new Set<string>();
  let inClone = false;
  for (const match of html.matchAll(
    new RegExp(
      `class="([^"]*\\b(?:swiper|slick)-slide\\b[^"]*)"|href="[^"]*/products/(${HANDLE})`,
      "gi",
    ),
  )) {
    if (match[1] !== undefined) inClone = CLONED_SLIDE.test(match[1]);
    else if (match[2] && !inClone) handles.add(match[2].toLowerCase());
  }
  return [...handles];
}

/** Products in the Shopify page section that starts at `start`. */
export function shopifySectionProducts(
  html: string,
  start: RegExp,
): PopularReading {
  const found = start.exec(html);
  if (!found)
    return { state: "unreadable", reason: "best-seller section not found" };
  const body = html.slice(found.index + found[0].length);
  const next = body.search(/id="shopify-section-/i);
  const handles = uniqueHandles(next === -1 ? body : body.slice(0, next));
  return handles.length > 0
    ? { state: "listed", handles }
    : { state: "unreadable", reason: "best-seller section has no products" };
}

const BEST_SELLER_BADGE =
  /^(?:most ordered|most popular|best[ -]?sellers?|our best[ -]?sellers?)$/i;

/** The page's markup. Page data inside script elements repeats the products. */
function markupOnly(html: string): string {
  const [first = "", ...rest] = html.split(/<script\b/i);
  return [
    first,
    ...rest.map((part) => {
      const end = /<\/script[^>]*>/i.exec(part);
      return end ? part.slice(end.index + end[0].length) : "";
    }),
  ].join("");
}

/** Lola products whose own listing carries a best-seller badge. */
export function lolaBadgedProducts(html: string): PopularReading {
  const visible = markupOnly(html);
  if (uniqueHandles(visible).length === 0)
    return { state: "unreadable", reason: "no products on the page" };
  const handles = new Set<string>();
  for (const link of visible.matchAll(
    new RegExp(
      `<a\\b[^>]*href="/products/(${HANDLE})[^"]*"[^>]*>([\\s\\S]*?)</a>`,
      "gi",
    ),
  )) {
    const badges = [
      ...(link[2] ?? "").matchAll(/data-ui="badge"[^>]*>([^<]+)</gi),
    ].map((badge) => (badge[1] ?? "").trim());
    if (link[1] && badges.some((text) => BEST_SELLER_BADGE.test(text)))
      handles.add(link[1].toLowerCase());
  }
  return handles.size > 0
    ? { state: "listed", handles: [...handles] }
    : { state: "none" };
}

export const POPULAR_SOURCES: readonly PopularSource[] = [
  {
    providerId: "medichecks",
    name: "Medichecks",
    url: "https://www.medichecks.com/collections/best-sellers",
    via: "firecrawl",
    read: (html) =>
      shopifySectionProducts(html, /id="shopify-section-[^"]*__product-grid"/i),
  },
  {
    // The sorted "all products" listing is closed to robots, so this reads the
    // "Our Best Selling Tests" section Goodbody puts on its homepage.
    providerId: "goodbody-clinic",
    name: "Goodbody Clinic",
    url: "https://goodbodyclinic.com/",
    via: "firecrawl",
    read: (html) =>
      shopifySectionProducts(
        html,
        /<h[1-6]\b[^>]*>(?:\s|<[^>]+>)*our best[ -]selling tests/i,
      ),
  },
  {
    providerId: "lola-health",
    name: "Lola Health",
    url: "https://lolahealth.com/blood-tests",
    via: "direct",
    read: lolaBadgedProducts,
  },
];

export interface CatalogueRow {
  id: string;
  test_name: string;
  url: string | null;
  is_popular: boolean | null;
  popularity_rank: number | null;
}

export interface PopularPlan {
  /** Rows to label, best seller first. Rank is the position plus one. */
  label: { id: string; test_name: string; rank: number }[];
  /** Listed by the provider but not in the catalogue (scans, for example). */
  unmatched: string[];
}

/** Matches the provider's list to catalogue rows by product link, never by name. */
export function planPopular(
  handles: readonly string[],
  rows: readonly CatalogueRow[],
): PopularPlan {
  const byHandle = new Map<string, CatalogueRow>();
  for (const row of rows) {
    const handle = productHandle(row.url);
    if (handle && !byHandle.has(handle)) byHandle.set(handle, row);
  }
  const label: PopularPlan["label"] = [];
  const unmatched: string[] = [];
  for (const handle of handles) {
    const row = byHandle.get(handle);
    if (!row) unmatched.push(handle);
    else if (label.length < MAX_POPULAR_PER_PROVIDER)
      label.push({
        id: row.id,
        test_name: row.test_name,
        rank: label.length + 1,
      });
  }
  return { label, unmatched };
}
