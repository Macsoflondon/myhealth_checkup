// Lola Health fallback price reader.
//
// Lola left Shopify around 10/12/2026: /products.json now answers 200 with an
// empty products array, while each product page still publishes its prices
// as schema.org JSON-LD (a ProductGroup with one Product per collection
// variant). This module discovers product pages from the sitemap, reads each
// one politely (single concurrency, spaced starts) and reports the one-off
// price per product. It only ever changes price and availability on rows it
// matched by URL handle, and only when writes are enabled. It never
// deactivates a row.
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.

export const LOLA_ORIGIN = "https://lolahealth.com";
export const LOLA_SITEMAP_URL = `${LOLA_ORIGIN}/sitemap.xml`;
/** Minimum gap between the starts of two page requests. */
export const LOLA_FALLBACK_MIN_GAP_MS = 1500;
const LOLA_HOSTS = new Set([
  "lolahealth.com",
  "www.lolahealth.com",
  "shop.lolahealth.com",
]);
const MAX_SAMPLES = 20;
const MAX_LISTED_HANDLES = 50;

/** The product handle of a Lola product URL, or null for any other URL. */
export function lolaHandle(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const parsed = new URL(url);
    if (!LOLA_HOSTS.has(parsed.hostname.toLowerCase())) return null;
    const match = /^\/products\/([^/]+)\/?$/i.exec(parsed.pathname);
    if (!match?.[1]) return null;
    const handle = decodeURIComponent(match[1]).trim().toLowerCase();
    return /^[a-z0-9][a-z0-9._-]{0,120}$/.test(handle) ? handle : null;
  } catch {
    return null;
  }
}

/** Product page URLs listed in Lola's sitemap, de-duplicated by handle. */
export function lolaProductUrlsFromSitemap(xml: string): string[] {
  const seen = new Set<string>();
  const urls: string[] = [];
  for (const match of xml.matchAll(/<loc>\s*([^<\s]+)\s*<\/loc>/gi)) {
    const loc = (match[1] ?? "").replace(/&amp;/g, "&");
    const handle = lolaHandle(loc);
    if (!handle || seen.has(handle)) continue;
    seen.add(handle);
    urls.push(`${LOLA_ORIGIN}/products/${handle}`);
  }
  return urls;
}

export interface LolaPagePrice {
  name: string | null;
  /** Lowest one-off price in GBP across the page's variants. */
  price: number;
  /** True when any one-off offer is in stock, false when none is, null when not stated. */
  inStock: boolean | null;
  /** Number of one-off offers the price was chosen from. */
  offers: number;
  /** Where the price was read: structured offers, the visible price, or the embedded product data. */
  source: "json-ld" | "page-price" | "product-json";
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);
const asArray = (value: unknown): unknown[] =>
  Array.isArray(value) ? value : value === undefined ? [] : [value];
const typesOf = (node: Json): string[] =>
  asArray(node["@type"]).filter((t): t is string => typeof t === "string");

/** Subscription offers are excluded: the catalogue stores the one-off price. */
function isSubscriptionOffer(offer: Json): boolean {
  const url = typeof offer["url"] === "string" ? offer["url"] : "";
  const name = typeof offer["name"] === "string" ? offer["name"] : "";
  if (/[?&]purchase=(?!once\b)[a-z_-]+/i.test(url)) return true;
  if (/subscri|every \d+ (?:week|month)/i.test(name)) return true;
  return asArray(offer["priceSpecification"]).some(
    (spec) =>
      isObject(spec) &&
      (spec["billingDuration"] !== undefined ||
        spec["billingIncrement"] !== undefined),
  );
}

function offerPrice(offer: Json): number | null {
  const currency = offer["priceCurrency"];
  if (typeof currency === "string" && currency.toUpperCase() !== "GBP")
    return null;
  const raw = typesOf(offer).includes("AggregateOffer")
    ? (offer["lowPrice"] ?? offer["price"])
    : offer["price"];
  const price =
    typeof raw === "number"
      ? raw
      : typeof raw === "string" && /^\d+(?:\.\d{1,2})?$/.test(raw.trim())
        ? Number(raw)
        : NaN;
  return Number.isFinite(price) && price > 0 && price < 100_000 ? price : null;
}

const validPrice = (value: number): boolean =>
  Number.isFinite(value) && value > 0 && value < 100_000;

/**
 * Pages whose JSON-LD carries no offers (single-variant products) still show
 * one price. The visible price element is read first. The embedded product
 * data is used only when every one-off amount on the page agrees, so a
 * related product's price can never be taken by mistake. Subscription
 * amounts live under different keys and are never read.
 */
function pagePriceWithoutOffers(
  html: string,
): Pick<LolaPagePrice, "price" | "source"> | null {
  const shown = new Set<number>();
  for (const match of html.matchAll(
    /data-testid=["']product-price["'][^>]*data-value=["'](\d+(?:\.\d{1,2})?)["']/g,
  ))
    shown.add(Number(match[1]));
  if (shown.size === 1) {
    const [price] = [...shown];
    if (price !== undefined && validPrice(price))
      return { price, source: "page-price" };
  }
  if (shown.size > 1) return null;
  const amounts = new Set<number>();
  for (const match of html.matchAll(
    /\\?"calculated_amount\\?":(\d+(?:\.\d{1,2})?)[^{}]{0,400}?\\?"currency_code\\?":\\?"gbp\\?"/g,
  ))
    amounts.add(Number(match[1]));
  if (amounts.size !== 1) return null;
  const [price] = [...amounts];
  return price !== undefined && validPrice(price)
    ? { price, source: "product-json" }
    : null;
}

/** Reads the one-off price from a Lola product page. */
export function parseLolaProductPage(html: string): LolaPagePrice | null {
  const products: Json[] = [];
  const scripts = html.matchAll(
    /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi,
  );
  for (const script of scripts) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(script[1] ?? "");
    } catch {
      continue;
    }
    for (const top of asArray(parsed)) {
      if (!isObject(top)) continue;
      for (const node of [top, ...asArray(top["@graph"])]) {
        if (!isObject(node)) continue;
        const types = typesOf(node);
        if (types.includes("Product") || types.includes("ProductGroup"))
          products.push(node);
      }
    }
  }
  const main = products[0];
  const name =
    main && typeof main["name"] === "string"
      ? main["name"].slice(0, 200)
      : null;
  const withoutOffers = (): LolaPagePrice | null => {
    const fallback = pagePriceWithoutOffers(html);
    return fallback ? { name, inStock: null, offers: 0, ...fallback } : null;
  };
  if (!main) return withoutOffers();
  const offers: Json[] = [];
  for (const node of [main, ...asArray(main["hasVariant"])]) {
    if (!isObject(node)) continue;
    for (const offer of asArray(node["offers"]))
      if (isObject(offer) && !isSubscriptionOffer(offer)) offers.push(offer);
  }
  const priced = offers
    .map((offer) => ({ offer, price: offerPrice(offer) }))
    .filter(
      (entry): entry is { offer: Json; price: number } => entry.price !== null,
    );
  if (priced.length === 0) return withoutOffers();
  const stated = priced
    .map(({ offer }) => offer["availability"])
    .filter((value): value is string => typeof value === "string");
  return {
    name,
    source: "json-ld",
    price: Math.min(...priced.map((entry) => entry.price)),
    inStock:
      stated.length === 0
        ? null
        : stated.some((value) =>
            /(?:InStock|PreOrder|BackOrder)$/i.test(value),
          ),
    offers: priced.length,
  };
}

export interface LolaStoredRow {
  id: string;
  url: string | null;
  price: number | null;
  in_stock: boolean | null;
}

export interface LolaFallbackSample {
  handle: string;
  name: string | null;
  price: number;
  in_stock: boolean | null;
  source: LolaPagePrice["source"];
  /** Stored catalogue price for a matched product, null when unmatched. */
  stored_price: number | null;
  matched: boolean;
}

export interface LolaFallbackReport {
  writes_enabled: boolean;
  products_found: number;
  pages_read: number;
  pages_failed: number;
  not_reached: number;
  matched: number;
  unmatched: number;
  price_differences: number;
  rows_written: number;
  /** Active stored rows whose handle the sitemap no longer lists. */
  stored_rows_not_in_sitemap: number;
  unmatched_handles: string[];
  /** Up to 50 pages that gave no price, each with the reason. */
  failed_pages: Array<{ handle: string; reason: string }>;
  sample_prices: LolaFallbackSample[];
  error?: string;
}

export interface LolaFallbackDeps {
  /** GET with the sync's existing User-Agent. Status 0 means the request threw. */
  fetchText: (url: string) => Promise<{ status: number; text: string }>;
  sleep: (ms: number) => Promise<unknown>;
  now: () => number;
  /** No page request starts at or after this time. */
  deadline: number;
  rows: LolaStoredRow[];
  writes: boolean;
  /** Called only when writes is true, and only with price and availability. */
  update: (
    id: string,
    patch: { price: number; in_stock?: boolean },
  ) => Promise<boolean>;
}

export async function runLolaFallback(
  deps: LolaFallbackDeps,
): Promise<LolaFallbackReport> {
  const report: LolaFallbackReport = {
    writes_enabled: deps.writes,
    products_found: 0,
    pages_read: 0,
    pages_failed: 0,
    not_reached: 0,
    matched: 0,
    unmatched: 0,
    price_differences: 0,
    rows_written: 0,
    stored_rows_not_in_sitemap: 0,
    unmatched_handles: [],
    failed_pages: [],
    sample_prices: [],
  };
  const sitemap = await deps.fetchText(LOLA_SITEMAP_URL);
  if (sitemap.status !== 200) {
    report.error = `sitemap HTTP ${sitemap.status || "fetch failed"}`;
    return report;
  }
  const urls = lolaProductUrlsFromSitemap(sitemap.text);
  report.products_found = urls.length;
  if (urls.length === 0) {
    report.error = "sitemap lists no product pages";
    return report;
  }
  const stored = new Map<string, LolaStoredRow[]>();
  for (const row of deps.rows) {
    const handle = lolaHandle(row.url);
    if (!handle) continue;
    const group = stored.get(handle);
    if (group) group.push(row);
    else stored.set(handle, [row]);
  }
  const listed = new Set(urls.map((url) => lolaHandle(url)));
  for (const handle of stored.keys())
    if (!listed.has(handle))
      report.stored_rows_not_in_sitemap += stored.get(handle)?.length ?? 0;

  // Products already in the catalogue first, so a short budget still covers them.
  const ordered = [
    ...urls.filter((url) => stored.has(lolaHandle(url) ?? "")),
    ...urls.filter((url) => !stored.has(lolaHandle(url) ?? "")),
  ];
  let lastStart = deps.now() - LOLA_FALLBACK_MIN_GAP_MS;
  for (const [index, url] of ordered.entries()) {
    const wait = LOLA_FALLBACK_MIN_GAP_MS - (deps.now() - lastStart);
    if (wait > 0) await deps.sleep(wait);
    if (deps.now() >= deps.deadline) {
      report.not_reached = ordered.length - index;
      break;
    }
    lastStart = deps.now();
    const handle = lolaHandle(url) ?? "";
    const page = await deps.fetchText(url);
    const parsed = page.status === 200 ? parseLolaProductPage(page.text) : null;
    if (!parsed) {
      report.pages_failed++;
      if (report.failed_pages.length < MAX_LISTED_HANDLES)
        report.failed_pages.push({
          handle,
          reason:
            page.status === 200
              ? "no one-off price found"
              : `HTTP ${page.status || "fetch failed"}`,
        });
      continue;
    }
    report.pages_read++;
    const rows = stored.get(handle) ?? [];
    const first = rows[0];
    if (first) report.matched++;
    else {
      report.unmatched++;
      if (report.unmatched_handles.length < MAX_LISTED_HANDLES)
        report.unmatched_handles.push(handle);
    }
    if (report.sample_prices.length < MAX_SAMPLES)
      report.sample_prices.push({
        handle,
        name: parsed.name,
        price: parsed.price,
        in_stock: parsed.inStock,
        source: parsed.source,
        stored_price: first?.price ?? null,
        matched: !!first,
      });
    for (const row of rows) {
      const priceDiffers =
        row.price === null || Math.abs(row.price - parsed.price) >= 0.005;
      if (priceDiffers) report.price_differences++;
      const stockDiffers =
        parsed.inStock !== null && parsed.inStock !== row.in_stock;
      if (!deps.writes || (!priceDiffers && !stockDiffers)) continue;
      const patch: { price: number; in_stock?: boolean } = {
        price: parsed.price,
      };
      if (parsed.inStock !== null) patch.in_stock = parsed.inStock;
      if (await deps.update(row.id, patch)) report.rows_written++;
    }
  }
  return report;
}
