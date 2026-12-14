// Lola Health page sync: Lola's only price path since it left Shopify around
// 10/12/2026 (/products.json is now an empty array).
//
// Each product page publishes its prices as schema.org JSON-LD (a ProductGroup
// with one Product per collection variant). This module reads the sitemap,
// then each stored product's page politely (single concurrency, spaced
// starts), and refreshes the price fields the Shopify path used to write:
// price, base_price, total_expected_cost, in_stock and the freshness
// timestamps. Phlebotomy and collection fee fields are never written.
// The price is the lowest one-off variant, never a subscription price.
//
// Delisting: a stored row is deactivated only when the sitemap no longer
// lists it AND its page answers 404 or 410 or lands on a listing page, on
// two consecutive runs. 403, 429, 5xx and timeouts never deactivate.
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.
import { lolaPriceModel } from "./lola-catalogue.ts";

export const LOLA_ORIGIN = "https://lolahealth.com";
export const LOLA_SITEMAP_URL = `${LOLA_ORIGIN}/sitemap.xml`;
/** Minimum gap between the starts of two page requests. */
export const LOLA_PAGE_MIN_GAP_MS = 1500;
const LOLA_HOSTS = new Set([
  "lolahealth.com",
  "www.lolahealth.com",
  "shop.lolahealth.com",
]);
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
  /** One-off variants as titled on the page, for the collection price model. */
  variants: Array<{ title: string; price: number }>;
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
    return fallback
      ? { name, inStock: null, offers: 0, variants: [], ...fallback }
      : null;
  };
  if (!main) return withoutOffers();
  // A page with collection variants shows the selected variant's price, not
  // the lowest one, so the visible price is only trusted on single products.
  const hasVariants =
    typesOf(main).includes("ProductGroup") ||
    asArray(main["hasVariant"]).length > 0;
  const offers: Array<{ offer: Json; title: string }> = [];
  for (const node of [main, ...asArray(main["hasVariant"])]) {
    if (!isObject(node)) continue;
    const title =
      typeof node["name"] === "string" ? node["name"].slice(0, 200) : "";
    for (const offer of asArray(node["offers"]))
      if (isObject(offer) && !isSubscriptionOffer(offer))
        offers.push({ offer, title });
  }
  const priced = offers
    .map(({ offer, title }) => ({ offer, title, price: offerPrice(offer) }))
    .filter(
      (entry): entry is { offer: Json; title: string; price: number } =>
        entry.price !== null,
    );
  if (priced.length === 0) return hasVariants ? null : withoutOffers();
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
    variants: priced.map(({ title, price }) => ({ title, price })),
  };
}

export interface LolaStoredRow {
  id: string;
  url: string | null;
  test_name: string | null;
  price: number | null;
  total_expected_cost: number | null;
  in_stock: boolean | null;
  clinic_phlebotomy_cost: number | null;
}

/** Everything the page sync may write. Fee fields are deliberately absent. */
export interface LolaRowPatch {
  price: number;
  base_price: number;
  total_expected_cost: number;
  in_stock?: boolean;
  last_validated_at: string;
  scraped_at: string;
  updated_at: string;
}

export interface LolaDelistEntry {
  id: string;
  handle: string;
  test_name: string | null;
  reason: string;
}

export interface LolaPriceChange {
  handle: string;
  test_name: string | null;
  price_from: number | null;
  price_to: number;
  total_from: number | null;
  total_to: number;
}

export interface LolaPageSyncReport {
  writes_enabled: boolean;
  products_in_sitemap: number;
  rows_checked: number;
  /** Stored rows whose page gave a one-off price: the run's tests_seen. */
  matched: number;
  updated: number;
  unchanged: number;
  pages_failed: number;
  not_reached: number;
  /** Sitemap products with no stored row. They are listed, never inserted. */
  not_in_catalogue: number;
  not_in_catalogue_handles: string[];
  price_changes: LolaPriceChange[];
  /** Price moves over 40 per cent, written but listed for review. */
  review_items: string[];
  failed_pages: Array<{ handle: string; reason: string }>;
  delisting: {
    rule: string;
    deactivated: LolaDelistEntry[];
    pending: LolaDelistEntry[];
    /** Row ids to deactivate if the next run finds them gone again. */
    pending_ids: string[];
  };
  error?: string;
}

export const LOLA_DELIST_RULE =
  "absent from the sitemap and the page answers 404 or 410 or lands on a listing page, on two consecutive runs";

export interface LolaPageSyncDeps {
  /** GET with the sync's User-Agent, following redirects. Status 0 means the request threw. */
  fetchText: (
    url: string,
  ) => Promise<{ status: number; text: string; finalUrl: string }>;
  sleep: (ms: number) => Promise<unknown>;
  now: () => number;
  /** No page request starts at or after this time. */
  deadline: number;
  /** Active stored rows, oldest check first. */
  rows: LolaStoredRow[];
  writes: boolean;
  /** Row ids the previous run found gone. */
  previousPendingIds: string[];
  /** Called only when writes is true. `changed` is true when a price or stock value moved. */
  update: (
    row: LolaStoredRow,
    patch: LolaRowPatch,
    changed: boolean,
  ) => Promise<boolean>;
  /** Called only when writes is true, for a row gone on two consecutive runs. */
  deactivate: (row: LolaStoredRow, reason: string) => Promise<boolean>;
}

const round2 = (n: number): number => Math.round(n * 100) / 100;
const differs = (a: number | null, b: number): boolean =>
  a === null || Math.abs(a - b) >= 0.005;

/** Why a fetched page counts as gone, or null when it does not. */
export function lolaGoneReason(page: {
  status: number;
  finalUrl: string;
}): string | null {
  if (page.status === 404 || page.status === 410) return `HTTP ${page.status}`;
  if (page.status === 200 && lolaHandle(page.finalUrl) === null)
    return "lands on a listing page";
  return null;
}

export async function runLolaPageSync(
  deps: LolaPageSyncDeps,
): Promise<LolaPageSyncReport> {
  const report: LolaPageSyncReport = {
    writes_enabled: deps.writes,
    products_in_sitemap: 0,
    rows_checked: 0,
    matched: 0,
    updated: 0,
    unchanged: 0,
    pages_failed: 0,
    not_reached: 0,
    not_in_catalogue: 0,
    not_in_catalogue_handles: [],
    price_changes: [],
    review_items: [],
    failed_pages: [],
    delisting: {
      rule: LOLA_DELIST_RULE,
      deactivated: [],
      pending: [],
      pending_ids: [],
    },
  };
  const sitemap = await deps.fetchText(LOLA_SITEMAP_URL);
  if (sitemap.status !== 200) {
    report.error = `sitemap HTTP ${sitemap.status || "fetch failed"}`;
    return report;
  }
  const listed = new Set(
    lolaProductUrlsFromSitemap(sitemap.text).map((url) => lolaHandle(url)),
  );
  report.products_in_sitemap = listed.size;
  if (listed.size === 0) {
    report.error = "sitemap lists no product pages";
    return report;
  }
  const targets = deps.rows
    .map((row) => ({ row, handle: lolaHandle(row.url) }))
    .filter(
      (target): target is { row: LolaStoredRow; handle: string } =>
        target.handle !== null,
    );
  const storedHandles = new Set(targets.map((target) => target.handle));
  for (const handle of listed) {
    if (!handle || storedHandles.has(handle)) continue;
    report.not_in_catalogue++;
    if (report.not_in_catalogue_handles.length < MAX_LISTED_HANDLES)
      report.not_in_catalogue_handles.push(handle);
  }
  // Rows the sitemap dropped go first so a short budget always re-checks them.
  const ordered = [
    ...targets.filter((target) => !listed.has(target.handle)),
    ...targets.filter((target) => listed.has(target.handle)),
  ];
  const previouslyPending = new Set(deps.previousPendingIds);
  const fail = (handle: string, reason: string) => {
    report.pages_failed++;
    if (report.failed_pages.length < MAX_LISTED_HANDLES)
      report.failed_pages.push({ handle, reason });
  };
  let lastStart = deps.now() - LOLA_PAGE_MIN_GAP_MS;
  for (const [index, { row, handle }] of ordered.entries()) {
    const wait = LOLA_PAGE_MIN_GAP_MS - (deps.now() - lastStart);
    if (wait > 0) await deps.sleep(wait);
    if (deps.now() >= deps.deadline) {
      report.not_reached = ordered.length - index;
      break;
    }
    lastStart = deps.now();
    report.rows_checked++;
    const page = await deps.fetchText(`${LOLA_ORIGIN}/products/${handle}`);
    const gone = lolaGoneReason(page);
    if (gone) {
      if (listed.has(handle)) {
        fail(handle, `${gone} but still in the sitemap`);
        continue;
      }
      const entry: LolaDelistEntry = {
        id: row.id,
        handle,
        test_name: row.test_name,
        reason: `not in sitemap, ${gone}`,
      };
      if (
        deps.writes &&
        previouslyPending.has(row.id) &&
        (await deps.deactivate(row, entry.reason))
      ) {
        report.delisting.deactivated.push(entry);
      } else {
        report.delisting.pending.push(entry);
        report.delisting.pending_ids.push(row.id);
      }
      continue;
    }
    if (page.status !== 200) {
      // 403, 429, 5xx and timeouts are inconclusive: the row is left alone.
      fail(handle, `HTTP ${page.status || "fetch failed"}`);
      continue;
    }
    const parsed = parseLolaProductPage(page.text);
    if (!parsed) {
      fail(handle, "no one-off price found");
      continue;
    }
    report.matched++;
    const model =
      parsed.variants.length > 1 ? lolaPriceModel(parsed.variants) : null;
    const price = model ? model.price : parsed.price;
    const total = model
      ? model.total_expected_cost
      : round2(price + (row.clinic_phlebotomy_cost ?? 0));
    const priceMoved = differs(row.price, price);
    const totalMoved = differs(row.total_expected_cost, total);
    const stockMoved =
      parsed.inStock !== null && parsed.inStock !== row.in_stock;
    const changed = priceMoved || totalMoved || stockMoved;
    if (changed) report.updated++;
    else report.unchanged++;
    if ((priceMoved || totalMoved) && report.price_changes.length < 50)
      report.price_changes.push({
        handle,
        test_name: row.test_name,
        price_from: row.price,
        price_to: price,
        total_from: row.total_expected_cost,
        total_to: total,
      });
    if (
      row.price &&
      Math.abs(price - row.price) / row.price > 0.4 &&
      report.review_items.length < 50
    )
      report.review_items.push(
        `${handle}: price moved from ${row.price} to ${price}`,
      );
    if (!deps.writes) continue;
    const stamp = new Date(deps.now()).toISOString();
    const patch: LolaRowPatch = {
      price,
      base_price: price,
      total_expected_cost: total,
      last_validated_at: stamp,
      scraped_at: stamp,
      updated_at: stamp,
    };
    if (parsed.inStock !== null) patch.in_stock = parsed.inStock;
    if (!(await deps.update(row, patch, changed)))
      fail(handle, "catalogue update failed");
  }
  return report;
}
