// Lola Health page sync: Lola's only price path since it left Shopify around
// 10/12/2026 (/products.json is now an empty array).
//
// Each product page publishes its prices as schema.org JSON-LD (a ProductGroup
// with one Product per collection variant). This module reads the sitemap,
// then each stored product's page politely (single concurrency, spaced
// starts), and refreshes the price fields the Shopify path used to write:
// price, base_price, in_stock and the freshness timestamps. The database works
// the total out when it stores a row. A page that says what is stored gets the
// timestamps only, many tests in one statement. The price is the lowest one-off variant, never a subscription
// price.
//
// Collection: a page with collection options also sets the route flags, both
// draw costs and the fee type and amount (lolaCollectionColumns). A
// single-option page states no collection options, so its columns are left as
// stored, except a stored self-collection kit with no draw route, whose fee is
// "none".
//
// Delisting: a stored row is deactivated only when the sitemap no longer
// lists it AND its page answers 404 or 410, lands on a listing page or opens
// another product, on two consecutive runs. 403, 429, 5xx and timeouts never
// deactivate.
//
// New products: a sitemap product with no stored row is added only when its
// page proves it is a blood test: Lola's own product record for that handle
// says it is not a gift card, its product type is a test or an add-on, and
// its breadcrumb sits under Blood tests. Gift cards and MRI scans are
// excluded by address before any request, and again from the page. Anything
// else is listed with its reason and never inserted.
//
// Imports nothing from Deno, npm or esm.sh, so Vitest can load it too.
import { clinicianReview } from "./clinician-review.ts";
import { DESCRIPTION_REMOVED, descriptionFromText } from "./description.ts";
import type { CollectionColumns, FeeColumns } from "./collection-routes.ts";
import {
  lolaCollectionColumns,
  lolaCollectionFields,
  lolaPriceModel,
} from "./lola-catalogue.ts";
import { JSON_LD_SCRIPT, scriptBodies } from "./html.ts";
import { HeldPrices } from "./held-prices.ts";
import { productPicture } from "./listing-image.ts";
import {
  priceRefused,
  type Rename,
  sameNameKey,
  sectionKey,
} from "./listing-rules.ts";
import { Removals } from "./removals.ts";
import type { PublishedMarkers, ReviewItem } from "./review-items.ts";
import {
  type ResultTimeColumns,
  resultTimeColumns,
} from "./parseTurnaround.ts";
import { unreadReason } from "./run-outcome.ts";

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
/** New product pages read per run, after every stored row has been checked. */
export const LOLA_MAX_NEW_PAGES = 30;
/** Lola product types that may be added. Biological-age kits and anything new stay out. */
export const LOLA_NEW_PRODUCT_TYPES: ReadonlySet<string> = new Set([
  "test",
  "add_on",
]);
/** The breadcrumb section a new product must sit under. */
export const LOLA_BLOOD_TEST_SECTION = "/blood-tests";
const MAX_MARKERS = 300;
/** Unchanged tests marked as checked in one statement. */
const CHECKED_AT_ONCE = 25;
const MAX_MARKER_JSON = 900_000;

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
  for (const script of scriptBodies(html, JSON_LD_SCRIPT)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(script);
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

// ---------------------------------------------------------------------------
// New products
// ---------------------------------------------------------------------------

/** "gift card" or "MRI scan" when a handle or title names one, else null. */
export function lolaExcludedKind(
  text: string | null | undefined,
): "gift card" | "MRI scan" | null {
  const value = String(text ?? "");
  if (/gift[\s_-]*cards?/i.test(value)) return "gift card";
  if (/\bmri\b|\bmrcp\b|(?:^|[\s_-])scans?$/i.test(value)) return "MRI scan";
  return null;
}

/** The page's embedded data: every script chunk, unescaped and joined. */
function embeddedPageData(html: string): string {
  let text = "";
  for (const match of html.matchAll(
    /self\.__next_f\.push\(\[1,("(?:[^"\\]|\\.)*")\]\)/g,
  )) {
    try {
      const part: unknown = JSON.parse(match[1] ?? '""');
      if (typeof part === "string") text += part;
    } catch {
      // A chunk that does not parse carries nothing we read.
    }
  }
  return text;
}

const jsonString = (raw: string | undefined): string | null => {
  if (raw === undefined) return null;
  try {
    const value: unknown = JSON.parse(`"${raw}"`);
    return typeof value === "string" && value.trim() ? value.trim() : null;
  } catch {
    return null;
  }
};

/**
 * A text of the embedded data. The site moves a long one out of its record and
 * leaves a reference ("$3a") to a row "3a:T9c4,<text>", whose length is in
 * bytes. Undefined when the text it points at is not on the page. The rows are
 * read in order: a text can hold what looks like the start of another row.
 */
function embeddedText(
  data: string,
  value: string | null,
): string | null | undefined {
  if (!value?.startsWith("$")) return value;
  if (value.startsWith("$$")) return value.slice(1);
  const wanted = /^\$([0-9a-f]+)$/.exec(value)?.[1];
  if (!wanted) return undefined;
  const text = /([0-9a-f]+):T([0-9a-f]+),/y;
  for (let at = 0; at < data.length;) {
    text.lastIndex = at;
    const row = text.exec(data);
    if (!row?.[1] || !row[2]) {
      const end = data.indexOf("\n", at);
      if (end < 0) return undefined;
      at = end + 1;
      continue;
    }
    const start = at + row[0].length;
    const size = parseInt(row[2], 16);
    const bytes = new TextEncoder().encode(data.slice(start, start + size));
    const held = new TextDecoder().decode(bytes.slice(0, size));
    if (row[1] === wanted) return held.trim() || null;
    at = start + held.length;
  }
  return undefined;
}

/** The JSON array starting at `start` (a "["), or null when it never closes. */
function jsonArrayAt(text: string, start: number): unknown[] | null {
  let depth = 0;
  let inString = false;
  const end = Math.min(text.length, start + MAX_MARKER_JSON);
  for (let i = start; i < end; i++) {
    const char = text[i];
    if (inString) {
      if (char === "\\") i++;
      else if (char === '"') inString = false;
      continue;
    }
    if (char === '"') inString = true;
    else if (char === "[" || char === "{") depth++;
    else if (char === "]" || char === "}") {
      depth--;
      if (depth === 0) {
        try {
          const parsed: unknown = JSON.parse(text.slice(start, i + 1));
          return Array.isArray(parsed) ? parsed : null;
        } catch {
          return null;
        }
      }
    }
  }
  return null;
}

/** What a Lola product page states about the product itself. */
export interface LolaProductFacts {
  title: string;
  /** The provider's own product description, verbatim. */
  description: string | null;
  isGiftCard: boolean;
  /** Lola's product type, such as "test", "add_on", "gift_card". */
  type: string | null;
  /** Breadcrumb parent, such as { name: "Blood tests", path: "/blood-tests" }. */
  section: { name: string; path: string } | null;
  imageUrl: string | null;
  /** Lola's advertised marker count, when the page shows a biomarker list. */
  markerTotal: number | null;
  markers: string[];
  /**
   * The number the shop's menu gives this product ("69 markers"), read only
   * when the page has no list of its own.
   */
  menuTotal: number | null;
  /** Verbatim, such as "Results in 2 working days". */
  turnaround: string | null;
  /**
   * True when the page shows "GMC-registered doctor review" for every option it
   * is sold with, false when every option comes without one, else null.
   */
  doctorReview: boolean | null;
}

/**
 * Reads Lola's own product record for `handle` from the page. Returns null
 * when the page carries no record for that handle, as on MRI scan pages.
 */
export function parseLolaProductFacts(
  html: string,
  handle: string,
): LolaProductFacts | null {
  const data = embeddedPageData(html);
  if (!data) return null;
  const text = String.raw`((?:[^"\\]|\\.)*)`;
  const safeHandle = handle.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const record = new RegExp(
    String.raw`\{"id":"prod_[A-Za-z0-9]+","title":"${text}","subtitle":(?:null|"(?:[^"\\]|\\.)*"),"description":(?:null|"${text}"),"handle":"${safeHandle}","is_giftcard":(true|false)`,
  ).exec(data);
  const title = jsonString(record?.[1]);
  if (!record || !title) return null;
  const description = embeddedText(data, jsonString(record[2]));
  // A description we cannot reach is not a missing one, so nothing is said.
  if (description === undefined) return null;
  const tail = data.slice(record.index, record.index + record[0].length + 3000);
  const typeId = /"type_id":"(ptyp_[A-Za-z0-9]+)"/.exec(tail)?.[1];
  const type = typeId
    ? (new RegExp(
        String.raw`"type":\{"id":"${typeId}","value":"([a-z0-9_-]{1,40})"`,
      ).exec(data)?.[1] ?? null)
    : null;
  const image = /"thumbnail":"(https:\/\/[^"\\\s]{1,400})"/.exec(tail)?.[1];
  let imageUrl: string | null = null;
  try {
    if (image && LOLA_HOSTS.has(new URL(image).hostname.toLowerCase()))
      imageUrl = productPicture(image);
  } catch {
    imageUrl = null;
  }

  let section: LolaProductFacts["section"] = null;
  for (const script of scriptBodies(html, JSON_LD_SCRIPT)) {
    let parsed: unknown;
    try {
      parsed = JSON.parse(script);
    } catch {
      continue;
    }
    for (const node of asArray(parsed)) {
      if (!isObject(node) || !typesOf(node).includes("BreadcrumbList"))
        continue;
      const parent = asArray(node["itemListElement"]).find(
        (item) => isObject(item) && Number(item["position"]) === 2,
      );
      if (!isObject(parent)) continue;
      const item = parent["item"];
      const href =
        typeof item === "string"
          ? item
          : isObject(item) && typeof item["@id"] === "string"
            ? item["@id"]
            : null;
      const name = typeof parent["name"] === "string" ? parent["name"] : "";
      try {
        const url = href ? new URL(href) : null;
        if (url && LOLA_HOSTS.has(url.hostname.toLowerCase()))
          section = {
            name: name.slice(0, 80),
            path: url.pathname.replace(/\/+$/, "") || "/",
          };
      } catch {
        section = null;
      }
    }
  }

  // The marker list is trusted only when the page has exactly one. The kits
  // that estimate ageing count measures, where the blood tests count markers.
  const markerBlocks = [
    ...data.matchAll(
      /"unit":"(?:biomarker|marker|measure)","total":(\d{1,4}),"categories":\[/g,
    ),
  ];
  let markerTotal: number | null = null;
  const markers: string[] = [];
  const block = markerBlocks.length === 1 ? markerBlocks[0] : undefined;
  if (block?.index !== undefined) {
    markerTotal = Number(block[1]);
    const categories = jsonArrayAt(data, block.index + block[0].length - 1);
    const seen = new Set<string>();
    for (const category of categories ?? []) {
      if (!isObject(category)) continue;
      for (const marker of asArray(category["markers"])) {
        const name =
          isObject(marker) && typeof marker["name"] === "string"
            ? marker["name"].trim()
            : "";
        const key = name.toLowerCase();
        if (!name || name.length > 120 || seen.has(key)) continue;
        seen.add(key);
        if (markers.length < MAX_MARKERS) markers.push(name);
      }
    }
  }

  const inMenu =
    markerBlocks.length === 0
      ? new RegExp(
          String.raw`"href":"/products/${safeHandle}"[^{}]{0,600}?"line":"(\d{1,4}) markers?"`,
        ).exec(data)?.[1]
      : undefined;

  const timings = new Set<string>();
  for (const match of data.matchAll(
    /"icon":"results","label":"(Results (?:in|within) [^"\\]{1,60})"/g,
  ))
    if (match[1]) timings.add(match[1].trim());
  const turnaround = timings.size === 1 ? ([...timings][0] ?? null) : null;

  // The page holds its row of facts twice, with and without a review, and this
  // says for each option which one it shows. Neither proves a review alone: an
  // add-on answers true here and its page never mentions one.
  const options = /"doctorReviewByVariant":\{([^{}]*)\}/.exec(data)?.[1] ?? "";
  const review = new Set(
    [...options.matchAll(/:(true|false)/g)].map((match) => match[1]),
  );

  return {
    title: title.slice(0, 200),
    description: descriptionFromText(description),
    isGiftCard: record[3] === "true",
    type,
    section,
    imageUrl,
    markerTotal: markerTotal && markerTotal > 0 ? markerTotal : null,
    markers,
    menuTotal: inMenu ? Number(inMenu) || null : null,
    turnaround,
    doctorReview:
      review.size !== 1
        ? null
        : !review.has("true")
          ? false
          : /"icon":"doctor","label":"[^"\\]*\bdoctor review\b/i.test(data) ||
            null,
  };
}

/** Why a product must not be added, or null when it is an eligible blood test. */
export function lolaNewProductBlock(
  handle: string,
  facts: LolaProductFacts | null,
): string | null {
  const byHandle = lolaExcludedKind(handle);
  if (byHandle) return byHandle;
  if (!facts) return "no product record on the page";
  if (facts.isGiftCard || facts.type === "gift_card") return "gift card";
  const byTitle = lolaExcludedKind(facts.title);
  if (byTitle) return byTitle;
  if (!facts.type || !LOLA_NEW_PRODUCT_TYPES.has(facts.type))
    return `product type "${facts.type ?? "not stated"}" is not a blood test type`;
  if (facts.section?.path !== LOLA_BLOOD_TEST_SECTION)
    return `listed under "${facts.section?.name || "no section"}", not Blood tests`;
  return null;
}

/** The row written for a newly discovered Lola blood test. */
export type LolaNewRow = Record<string, unknown> & {
  provider_id: "lola-health";
  provider_test_id: string;
  test_name: string;
  url: string;
  price: number;
  is_addon: boolean;
};

/** provider_section_category_map rows for Lola, keyed by source_section. */
export type LolaCategoryMap = Record<
  string,
  { canonical_category: string; needs_review: boolean }
>;

/**
 * The category the existing section mapping gives a new product, or null
 * when no confirmed mapping matches its section. A mapping row still marked
 * for review does not count: the product is flagged for review instead.
 */
export function lolaCategoryFor(
  section: LolaProductFacts["section"],
  map: LolaCategoryMap | undefined,
): string | null {
  if (!section?.name || !map) return null;
  const hit = map[sectionKey(section.name)];
  return hit && !hit.needs_review && hit.canonical_category
    ? hit.canonical_category
    : null;
}

/** What Lola's product record states beyond the price, as stored columns. */
export interface LolaStatedColumns {
  /** True, false or not stated: see clinician-review.ts. */
  gp_review_included: boolean | null;
  /** The record's own description, or empty: see description.ts. */
  description_scraped: string | null;
  description: string | null;
  description_source: string | null;
  /** The page's own result time, or not stated: never an assumed one. */
  turnaround_days_text: string | null;
  turnaround_raw: string | null;
  turnaround_days: number | null;
  turnaround_hours: number | null;
  turnaround_unit: string | null;
  turnaround_not_stated: boolean | null;
}

/** "Results in 2 working days" is stored whole, and shown as "2 working days". */
function lolaResultTime(stated: string | null): ResultTimeColumns {
  const columns = resultTimeColumns(stated);
  return columns.turnaround_days_text === null
    ? columns
    : {
        ...columns,
        turnaround_days_text: columns.turnaround_days_text
          .replace(/^Results (?:in|within) /i, "")
          .trim(),
      };
}

/**
 * The columns a product record states, for a new row and for a stored one.
 * A stored row is compared with them once a day, with its marker list.
 */
export function lolaStatedColumns(facts: LolaProductFacts): LolaStatedColumns {
  return {
    gp_review_included:
      facts.doctorReview === false
        ? false
        : (clinicianReview(facts.description) ?? facts.doctorReview),
    description_scraped: facts.description,
    description: facts.description,
    description_source: facts.description ? "scraped_verbatim" : null,
    ...lolaResultTime(facts.turnaround),
  };
}

/**
 * Builds the catalogue row for a new product from what its page states.
 * Fees come from the page's collection variants, as on the old feed path.
 * Anything the page does not state is flagged as not stated, never guessed.
 */
export function buildLolaNewRow(
  handle: string,
  facts: LolaProductFacts,
  page: LolaPagePrice,
  stamp: string,
  category: string | null = null,
): LolaNewRow {
  const url = `${LOLA_ORIGIN}/products/${handle}`;
  const model = page.variants.length > 1 ? lolaPriceModel(page.variants) : null;
  const price = model ? model.price : page.price;
  const collection = lolaCollectionFields(facts.title, handle, model);
  // Fees follow the same rules as for a stored row.
  const stated = lolaCollectionColumns(page.variants);
  const fee: FeeColumns | null =
    stated ??
    (collection.home_kit_available &&
    !collection.clinic_visit_available &&
    !collection.home_phlebotomy_option
      ? { collection_fee_type: "none", collection_fee_amount: 0 }
      : null);
  const row: LolaNewRow = {
    provider_id: "lola-health",
    provider_test_id: handle,
    test_name: facts.title,
    url,
    scrape_source_url: url,
    policy_source_url: url,
    price,
    base_price: price,
    collection_fee: 0,
    // A single-option page states no draw cost, and 0 would say "included".
    clinic_phlebotomy_cost: null,
    home_phlebotomy_cost: null,
    ...collection,
    ...stated,
    ...(fee
      ? {
          collection_fee_type: fee.collection_fee_type,
          collection_fee_amount: fee.collection_fee_amount,
        }
      : {}),
    is_addon: facts.type === "add_on",
    is_active: true,
    last_validated_at: stamp,
    scraped_at: stamp,
    updated_at: stamp,
  };
  if (page.inStock !== null) row["in_stock"] = page.inStock;
  Object.assign(row, lolaStatedColumns(facts));
  if (facts.imageUrl) row["image_url"] = facts.imageUrl;
  // The section is stored as Lola states it. The category is set only from a
  // confirmed section mapping, never guessed from the name.
  if (facts.section?.name) {
    const section = sectionKey(facts.section.name);
    if (section) row["source_section"] = section;
  }
  if (category) {
    row["canonical_category"] = category;
    row["category"] = facts.section?.name ?? category;
  }
  if (facts.description) row["description_generated_at"] = stamp;
  // The advertised count is stored as stated. The list is stored only when
  // it names exactly that many markers.
  const { list: listed, count } = lolaPublishedMarkers(facts);
  if (count !== null) row["biomarker_count"] = count;
  if (listed) row["biomarkers_list"] = listed;
  row["biomarkers_not_stated"] = !listed;
  row["data_status"] =
    listed && row["turnaround_days_text"] && facts.description
      ? "complete"
      : "partial";
  return row;
}

export interface LolaNewProductEntry {
  handle: string;
  test_name: string;
  price: number;
  is_addon: boolean;
  biomarkers: number | null;
  /** Category slug from the section mapping, or null when flagged for review. */
  category: string | null;
}

export interface LolaStoredRow {
  id: string;
  url: string | null;
  test_name: string | null;
  price: number | null;
  in_stock: boolean | null;
  clinic_phlebotomy_cost: number | null;
  home_phlebotomy_cost?: number | null;
  collection_fee_type?: string | null;
  collection_fee_amount?: number | null;
  home_kit_available?: boolean | null;
  clinic_visit_available?: boolean | null;
  home_phlebotomy_option?: boolean | null;
  biomarkers_list?: unknown;
  biomarker_count?: number | null;
  biomarker_count_qualifier?: string | null;
  gp_review_included?: boolean | null;
  description_scraped?: string | null;
  description?: string | null;
  description_source?: string | null;
  turnaround_days_text?: string | null;
  turnaround_raw?: string | null;
  turnaround_days?: number | null;
  turnaround_hours?: number | null;
  turnaround_unit?: string | null;
  turnaround_not_stated?: boolean | null;
  original_price?: number | null;
  was_price?: number | null;
}

/**
 * Everything the page sync may write. The collection columns are present only
 * when the page's options prove them; the biomarker columns only when a stored
 * list was empty.
 */
export interface LolaRowPatch
  extends
    Partial<CollectionColumns>,
    Partial<FeeColumns>,
    Partial<LolaStatedColumns> {
  price: number;
  base_price: number;
  /** Written when Lola moved the test to a new address. */
  url?: string;
  scrape_source_url?: string;
  policy_source_url?: string;
  biomarkers_list?: string[] | null;
  biomarker_count?: number | null;
  biomarker_count_qualifier?: string | null;
  biomarkers_not_stated?: boolean;
  in_stock?: boolean;
  /** Written only with a changed description. */
  description_generated_at?: string | null;
  /** Only ever null: Lola's offers hold one price, so a stored was price is old. */
  original_price?: null;
  was_price?: null;
  last_validated_at: string;
  scraped_at: string;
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
}

export interface LolaPageSyncReport {
  writes_enabled: boolean;
  products_in_sitemap: number;
  rows_checked: number;
  /** Stored rows whose page gave a one-off price: the run's tests_seen. */
  matched: number;
  /** Tests whose product record was read and gives no description. */
  without_description: number;
  /** Matched rows by collection fee type after this run; "not_stated" when unset. */
  fee_types: Record<string, number>;
  updated: number;
  unchanged: number;
  pages_failed: number;
  not_reached: number;
  /** Sitemap products with no active stored row, before any eligibility check. */
  not_in_catalogue: number;
  not_in_catalogue_handles: string[];
  new_products: {
    rule: string;
    /** Inserted this run (writes on). */
    added: LolaNewProductEntry[];
    /** Eligible but not written because writes are off. */
    eligible: LolaNewProductEntry[];
    /** Excluded by address without a request. */
    gift_cards: number;
    mri_scans: number;
    /** Pages read and not added, with the reason. */
    skipped: Array<{ handle: string; reason: string }>;
    /** Added with no category because no section mapping matched. Needs review. */
    category_review: string[];
    /** On sale but switched off here: a review item, never re-added. */
    inactive_in_catalogue: string[];
    pages_read: number;
    not_reached: number;
  };
  price_changes: LolaPriceChange[];
  /** Tests the provider gave a new name, read with the marker lists. */
  renamed: Rename[];
  /** Facts most pages stopped stating at once, so none was removed. */
  doubts: string[];
  /** Price moves over 40 per cent, and tests added without a category. */
  review_items: ReviewItem[];
  failed_pages: Array<{ handle: string; reason: string }>;
  /** Tests whose product page states no one-off price: not for sale now. */
  without_price: LolaDelistEntry[];
  delisting: {
    rule: string;
    deactivated: LolaDelistEntry[];
    pending: LolaDelistEntry[];
    /** Row ids to deactivate if the next run finds them gone again. */
    pending_ids: string[];
  };
  error?: string;
}

export const LOLA_NEW_PRODUCT_RULE =
  "added only when Lola's product record says it is not a gift card, its type is a test or an add-on, and its breadcrumb is Blood tests; gift cards and MRI scans are never added";

export const LOLA_DELIST_RULE =
  "absent from the sitemap and the page answers 404 or 410, lands on a listing page or opens another product, on two consecutive runs";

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
  /** Stored rows that are switched off. Their products are never re-added. */
  inactiveRows?: ReadonlyArray<Pick<LolaStoredRow, "id" | "url" | "test_name">>;
  /** Lola's rows of provider_section_category_map. */
  categoryMap?: LolaCategoryMap;
  /** Called only when writes is true, for an eligible new blood test. */
  insert?: (row: LolaNewRow) => Promise<boolean>;
  writes: boolean;
  /**
   * Compares a stored list with the page's. Called for the tests `wants`
   * names, because reading the marker list costs far more than the price.
   * Returns the columns to write, none when the stored list stands.
   */
  compare?: {
    wants: (handle: string) => boolean;
    run: (
      row: LolaStoredRow,
      published: PublishedMarkers,
    ) => Pick<
      LolaRowPatch,
      | "biomarkers_list"
      | "biomarker_count"
      | "biomarker_count_qualifier"
      | "biomarkers_not_stated"
    >;
  };
  /**
   * Stores the name Lola's product record gives a test when it is another one.
   * With writes off it only says what it would do.
   */
  rename?: (
    row: LolaStoredRow,
    title: string,
    url: string,
  ) => Promise<Rename | null>;
  /** Row ids the previous run found gone. */
  previousPendingIds: string[];
  /** Called only when writes is true, for a row whose page says something new. */
  update: (row: LolaStoredRow, patch: LolaRowPatch) => Promise<boolean>;
  /**
   * Called only when writes is true, with rows whose page says what is stored.
   * Marks them as checked and answers false when that failed.
   */
  checked: (ids: string[], stamp: string) => Promise<boolean>;
  /** Called only when writes is true, for a row gone on two consecutive runs. */
  deactivate: (row: LolaStoredRow, reason: string) => Promise<boolean>;
}

const differs = (a: number | null, b: number): boolean =>
  a === null || Math.abs(a - b) >= 0.005;
const numberOrNull = (value: unknown): number | null =>
  value === null || value === undefined || !Number.isFinite(Number(value))
    ? null
    : Number(value);
const sameAmount = (stored: unknown, next: number | null): boolean => {
  const current = numberOrNull(stored);
  return current === null || next === null
    ? current === next
    : Math.abs(current - next) < 0.005;
};

/** The biomarkers a Lola page itemises, only when they add up to its number. */
export function lolaPublishedMarkers(
  facts: LolaProductFacts | null,
): PublishedMarkers {
  const count = facts?.markerTotal ?? null;
  if (!facts || count === null)
    return {
      list: null,
      count: facts?.menuTotal ?? null,
      reason: "the page does not itemise what is measured",
      // Lola counts them and names none: a list we hold is not Lola's.
      ...(facts?.menuTotal ? { namesNone: true } : {}),
    };
  return facts.markers.length === count
    ? { list: facts.markers, count, reason: "" }
    : {
        list: null,
        count,
        reason: `the page states ${count} biomarkers but names ${facts.markers.length}`,
      };
}

type StoredRowFee = Partial<CollectionColumns> & FeeColumns;

/**
 * The collection columns this run writes for a stored row, or null when the
 * page states no collection options and the row is not a kit with no draw.
 */
export function lolaStoredRowFee(
  row: LolaStoredRow,
  variants: LolaPagePrice["variants"],
): StoredRowFee | null {
  const stated = lolaCollectionColumns(variants);
  if (stated) return stated;
  return row.home_kit_available === true &&
    row.clinic_visit_available !== true &&
    row.home_phlebotomy_option !== true
    ? { collection_fee_type: "none", collection_fee_amount: 0 }
    : null;
}

/**
 * Why a fetched page counts as gone, or null when it does not. An address that
 * opens another product is gone too, because the price there is not this
 * test's. `isSame` says when that page is the same test at a new address.
 */
export function lolaGoneReason(
  page: { status: number; finalUrl: string },
  handle: string,
  isSame: (landed: string) => boolean = () => false,
): string | null {
  if (page.status === 404 || page.status === 410)
    return unreadReason(page.status);
  if (page.status !== 200) return null;
  const landed = lolaHandle(page.finalUrl);
  if (landed === null) return "its address opens a list of products";
  return landed === handle || isSame(landed)
    ? null
    : "its address opens another product";
}

export async function runLolaPageSync(
  deps: LolaPageSyncDeps,
): Promise<LolaPageSyncReport> {
  const report: LolaPageSyncReport = {
    writes_enabled: deps.writes,
    products_in_sitemap: 0,
    rows_checked: 0,
    matched: 0,
    without_description: 0,
    fee_types: {},
    updated: 0,
    unchanged: 0,
    pages_failed: 0,
    not_reached: 0,
    not_in_catalogue: 0,
    not_in_catalogue_handles: [],
    new_products: {
      rule: LOLA_NEW_PRODUCT_RULE,
      added: [],
      eligible: [],
      gift_cards: 0,
      mri_scans: 0,
      skipped: [],
      category_review: [],
      inactive_in_catalogue: [],
      pages_read: 0,
      not_reached: 0,
    },
    price_changes: [],
    renamed: [],
    doubts: [],
    review_items: [],
    failed_pages: [],
    without_price: [],
    delisting: {
      rule: LOLA_DELIST_RULE,
      deactivated: [],
      pending: [],
      pending_ids: [],
    },
  };
  const sitemap = await deps.fetchText(LOLA_SITEMAP_URL);
  if (sitemap.status !== 200) {
    report.error = `the sitemap could not be read: ${unreadReason(sitemap.status)}`;
    return report;
  }
  const listed = new Set(
    lolaProductUrlsFromSitemap(sitemap.text).map((url) => lolaHandle(url)),
  );
  report.products_in_sitemap = listed.size;
  if (listed.size === 0) {
    report.error = "the sitemap lists no product pages";
    return report;
  }
  const targets = deps.rows
    .map((row) => ({ row, handle: lolaHandle(row.url) }))
    .filter(
      (target): target is { row: LolaStoredRow; handle: string } =>
        target.handle !== null,
    );
  const storedHandles = new Set(targets.map((target) => target.handle));
  const inactive = new Map(
    (deps.inactiveRows ?? []).map((row) => [lolaHandle(row.url), row]),
  );
  const candidates: string[] = [];
  for (const handle of listed) {
    if (!handle || storedHandles.has(handle)) continue;
    report.not_in_catalogue++;
    if (report.not_in_catalogue_handles.length < MAX_LISTED_HANDLES)
      report.not_in_catalogue_handles.push(handle);
    const kind = lolaExcludedKind(handle);
    if (kind === "gift card") report.new_products.gift_cards++;
    else if (kind === "MRI scan") report.new_products.mri_scans++;
    else candidates.push(handle);
  }
  // New products first: a switched-off one is only read to tell a person.
  candidates.sort((a, b) => Number(inactive.has(a)) - Number(inactive.has(b)));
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
  // Stored rows whose page said nothing new, waiting to be marked as checked.
  let waiting: Array<{ id: string; handle: string }> = [];
  const markChecked = async (): Promise<void> => {
    const batch = waiting;
    waiting = [];
    if (batch.length === 0) return;
    const stamp = new Date(deps.now()).toISOString();
    if (
      !(await deps.checked(
        batch.map(({ id }) => id),
        stamp,
      ))
    )
      for (const { handle } of batch) fail(handle, "catalogue update failed");
  };
  const removals = new Removals<LolaStoredRow>();
  // Every write waits until the prices read so far look like the stored ones.
  // Made by functions, so that no page of up to 1 MB waits with its test.
  const prices = new HeldPrices();
  const writeOf =
    (row: LolaStoredRow, handle: string, patch: LolaRowPatch) =>
    async (): Promise<void> => {
      if (!(await deps.update(row, patch)))
        fail(handle, "catalogue update failed");
    };
  /** A test that was left as it is was neither updated nor checked. */
  const leaveOut =
    (row: LolaStoredRow, handle: string, updated: boolean, renamed: boolean) =>
    (why?: string): void => {
      if (!renamed && updated) report.updated--;
      else if (!renamed) report.unchanged--;
      if (!why) return;
      report.price_changes = report.price_changes.filter(
        (move) => move.handle !== handle,
      );
      report.review_items = report.review_items.filter(
        (item) => item.kind !== "price" || item.test_id !== row.id,
      );
      report.review_items.push({
        kind: "price",
        message: why,
        url: `${LOLA_ORIGIN}/products/${handle}`,
        test_id: row.id,
        ...(row.test_name ? { test_name: row.test_name } : {}),
      });
    };
  const markOf = (id: string, handle: string) => async (): Promise<void> => {
    waiting.push({ id, handle });
    if (waiting.length >= CHECKED_AT_ONCE) await markChecked();
  };
  /** The price each page gave, because every write states it. */
  const priceOf = new Map<string, number>();
  /** Rows this run wrote something else on, already counted as updated. */
  const written = new Set<string>();
  let lastStart = deps.now() - LOLA_PAGE_MIN_GAP_MS;
  for (const [index, { row, handle: asked }] of ordered.entries()) {
    let handle = asked;
    const wait = LOLA_PAGE_MIN_GAP_MS - (deps.now() - lastStart);
    if (wait > 0) await deps.sleep(wait);
    if (deps.now() >= deps.deadline) {
      report.not_reached = ordered.length - index;
      break;
    }
    lastStart = deps.now();
    report.rows_checked++;
    const page = await deps.fetchText(`${LOLA_ORIGIN}/products/${handle}`);
    const gone = lolaGoneReason(
      page,
      handle,
      (landed) =>
        !storedHandles.has(landed) &&
        sameNameKey(parseLolaProductFacts(page.text, landed)?.title) ===
          sameNameKey(row.test_name),
    );
    if (gone) {
      if (listed.has(handle)) {
        fail(handle, `${gone}, but the sitemap still lists it`);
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
      fail(handle, unreadReason(page.status));
      continue;
    }
    // The same test at a new address: it is followed, and not added again.
    const landed = lolaHandle(page.finalUrl) ?? handle;
    const followed = landed !== handle;
    if (followed) {
      handle = landed;
      storedHandles.add(landed);
      const at = candidates.indexOf(landed);
      if (at >= 0) candidates.splice(at, 1);
      report.review_items.push({
        kind: "listing",
        message:
          "The provider moved this test to a new address. We followed it.",
        url: `${LOLA_ORIGIN}/products/${landed}`,
        test_id: row.id,
        ...(row.test_name ? { test_name: row.test_name } : {}),
      });
    }
    const parsed = parseLolaProductPage(page.text);
    if (!parsed) {
      // With Lola's own product record on the page, the provider shows the
      // test and does not sell it. Without one we could not read the page.
      if (parseLolaProductFacts(page.text, handle))
        report.without_price.push({
          id: row.id,
          handle,
          test_name: row.test_name,
          reason: "no one-off price on its page",
        });
      else fail(handle, "no one-off price found");
      continue;
    }
    report.matched++;
    const model =
      parsed.variants.length > 1 ? lolaPriceModel(parsed.variants) : null;
    const price = model ? model.price : parsed.price;
    const fee = lolaStoredRowFee(row, parsed.variants);
    const feeType = fee?.collection_fee_type ?? row.collection_fee_type ?? null;
    report.fee_types[feeType ?? "not_stated"] =
      (report.fee_types[feeType ?? "not_stated"] ?? 0) + 1;
    const priceMoved = differs(row.price, price);
    const stockMoved =
      parsed.inStock !== null && parsed.inStock !== row.in_stock;
    const feeMoved =
      fee !== null &&
      (row.collection_fee_type !== fee.collection_fee_type ||
        !sameAmount(row.collection_fee_amount, fee.collection_fee_amount) ||
        (fee.clinic_phlebotomy_cost !== undefined &&
          !sameAmount(
            row.clinic_phlebotomy_cost,
            fee.clinic_phlebotomy_cost,
          )) ||
        (fee.home_phlebotomy_cost !== undefined &&
          !sameAmount(row.home_phlebotomy_cost, fee.home_phlebotomy_cost)) ||
        (
          [
            "home_kit_available",
            "clinic_visit_available",
            "home_phlebotomy_option",
          ] as const
        ).some((flag) => fee[flag] !== undefined && fee[flag] !== row[flag]));
    if (priceMoved && report.price_changes.length < 50)
      report.price_changes.push({
        handle,
        test_name: row.test_name,
        price_from: row.price,
        price_to: price,
      });
    if (
      row.price &&
      Math.abs(price - row.price) / row.price > 0.4 &&
      report.review_items.length < 50
    )
      report.review_items.push({
        kind: "price",
        message: `The price moved from £${row.price} to £${price}.`,
        url: `${LOLA_ORIGIN}/products/${handle}`,
        test_id: row.id,
        ...(row.test_name ? { test_name: row.test_name } : {}),
      });
    // The product record is read for this run's quarter only: it costs far
    // more than the price.
    const facts = deps.compare?.wants(handle)
      ? parseLolaProductFacts(page.text, handle)
      : null;
    let markers: Partial<LolaRowPatch> = deps.compare?.wants(handle)
      ? deps.compare.run(row, lolaPublishedMarkers(facts))
      : {};
    // What the record states is written where it differs from the stored row,
    // "not stated" included. A page with no record states nothing.
    const stated: Partial<LolaStatedColumns> = {};
    if (facts) {
      const now = lolaStatedColumns(facts);
      for (const column of Object.keys(now) as Array<keyof LolaStatedColumns>)
        if ((row[column] ?? null) !== now[column])
          Object.assign(stated, { [column]: now[column] });
      if (!facts.description) report.without_description++;
      // What the record no longer states is removed once the pages are read.
      // A test's page prints a result time and an add-on's page never does, so
      // an add-on's silence says nothing about our reading.
      const rest =
        removals.take(
          row,
          { ...stated, ...markers },
          facts.type === "add_on" ? ["result time"] : [],
        ) ?? {};
      for (const column of Object.keys(stated))
        if (!(column in rest)) delete stated[column as keyof LolaStatedColumns];
      markers = Object.fromEntries(
        Object.entries(markers).filter(([column]) => column in rest),
      );
      if (!priceRefused({ held: row.price, next: price }))
        priceOf.set(row.id, price);
    }
    // The page's offers hold one price each and no was price, so a stored one
    // was kept from an older run and is removed.
    const staleWasPrice = row.original_price != null || row.was_price != null;
    const rename =
      facts && deps.rename
        ? await deps.rename(
            row,
            facts.title,
            `${LOLA_ORIGIN}/products/${handle}`,
          )
        : null;
    if (rename) report.renamed.push(rename);
    const changed =
      followed ||
      rename !== null ||
      priceMoved ||
      stockMoved ||
      feeMoved ||
      staleWasPrice ||
      Object.keys(markers).length > 0 ||
      Object.keys(stated).length > 0;
    if (changed) {
      report.updated++;
      written.add(row.id);
    } else report.unchanged++;
    if (!deps.writes || !changed) {
      prices.take(row.price, price, {
        write: deps.writes ? markOf(row.id, handle) : () => Promise.resolve(),
        leave: leaveOut(row, handle, changed, rename !== null),
      });
      await prices.release(CHECKED_AT_ONCE);
      continue;
    }
    const stamp = new Date(deps.now()).toISOString();
    const patch: LolaRowPatch = {
      price,
      base_price: price,
      last_validated_at: stamp,
      scraped_at: stamp,
      ...markers,
      ...stated,
      ...fee,
    };
    if (followed) {
      patch.url = `${LOLA_ORIGIN}/products/${handle}`;
      patch.scrape_source_url = patch.url;
    }
    if ("description" in stated)
      patch.description_generated_at = stated.description ? stamp : null;
    if (staleWasPrice)
      Object.assign(patch, { original_price: null, was_price: null });
    // The page the fee was read from.
    if (fee?.home_kit_available !== undefined)
      patch.policy_source_url = `${LOLA_ORIGIN}/products/${handle}`;
    if (parsed.inStock !== null) patch.in_stock = parsed.inStock;
    prices.take(row.price, price, {
      write: writeOf(row, handle, patch),
      leave: leaveOut(row, handle, true, rename !== null),
    });
    await prices.release(CHECKED_AT_ONCE);
  }
  const problem = ({ message }: { message: string }) =>
    void report.doubts.push(message);
  const inPounds = await prices.settle({ problem });
  await markChecked();
  if (!inPounds) {
    // No price moved: what was noted as a move was our reading.
    report.price_changes = [];
    report.review_items = report.review_items.filter(
      ({ kind }) => kind !== "price",
    );
  }
  const removed = inPounds ? removals.settle({ problem }) : [];
  for (const { row, columns, facts } of removed) {
    const handle = lolaHandle(row.url) ?? "";
    if (!written.has(row.id)) {
      report.updated++;
      report.unchanged--;
    }
    if (facts.includes("description") && report.review_items.length < 50)
      report.review_items.push({
        kind: "listing",
        message: DESCRIPTION_REMOVED,
        url: `${LOLA_ORIGIN}/products/${handle}`,
        test_id: row.id,
        ...(row.test_name ? { test_name: row.test_name } : {}),
      });
    if (!deps.writes) continue;
    const price = priceOf.get(row.id) ?? row.price ?? 0;
    const stamp = new Date(deps.now()).toISOString();
    const patch: LolaRowPatch = {
      price,
      base_price: price,
      last_validated_at: stamp,
      scraped_at: stamp,
      ...columns,
      ...(facts.includes("description")
        ? { description_generated_at: null }
        : {}),
    };
    if (!(await deps.update({ ...row, price }, patch)))
      fail(handle, "catalogue update failed");
  }
  // New products are read last, so stored prices always refresh first.
  const fresh = report.new_products;
  const skip = (handle: string, reason: string) => {
    if (fresh.skipped.length < MAX_LISTED_HANDLES)
      fresh.skipped.push({ handle, reason });
  };
  for (const [index, handle] of (inPounds ? candidates : []).entries()) {
    if (report.not_reached > 0 || index >= LOLA_MAX_NEW_PAGES) {
      fresh.not_reached = candidates.length - index;
      break;
    }
    const wait = LOLA_PAGE_MIN_GAP_MS - (deps.now() - lastStart);
    if (wait > 0) await deps.sleep(wait);
    if (deps.now() >= deps.deadline) {
      fresh.not_reached = candidates.length - index;
      break;
    }
    lastStart = deps.now();
    fresh.pages_read++;
    const page = await deps.fetchText(`${LOLA_ORIGIN}/products/${handle}`);
    const gone = lolaGoneReason(page, handle);
    if (gone || page.status !== 200) {
      skip(handle, gone ?? unreadReason(page.status));
      continue;
    }
    const facts = parseLolaProductFacts(page.text, handle);
    const blocked = lolaNewProductBlock(handle, facts);
    if (blocked || !facts) {
      skip(handle, blocked ?? "no product record on the page");
      continue;
    }
    const parsed = parseLolaProductPage(page.text);
    if (!parsed) {
      skip(handle, "no one-off price found");
      continue;
    }
    const off = inactive.get(handle);
    if (off) {
      fresh.inactive_in_catalogue.push(handle);
      report.review_items.push({
        kind: "listing",
        message:
          "On sale at the provider, but switched off here. The sync leaves it off.",
        url: `${LOLA_ORIGIN}/products/${handle}`,
        test_id: off.id,
        ...(off.test_name ? { test_name: off.test_name } : {}),
      });
      continue;
    }
    const category = lolaCategoryFor(facts.section, deps.categoryMap);
    const row = buildLolaNewRow(
      handle,
      facts,
      parsed,
      new Date(deps.now()).toISOString(),
      category,
    );
    const waits = prices.refusesNew(row.price, deps.rows);
    if (waits) {
      skip(handle, waits);
      report.review_items.push({
        kind: "price",
        message: `Not added at £${row.price}: ${waits}.`,
        url: row.url,
        test_name: row.test_name,
      });
      continue;
    }
    const entry: LolaNewProductEntry = {
      handle,
      test_name: row.test_name,
      price: row.price,
      is_addon: row.is_addon,
      biomarkers:
        typeof row["biomarker_count"] === "number"
          ? row["biomarker_count"]
          : null,
      category,
    };
    if (!deps.writes || !deps.insert) fresh.eligible.push(entry);
    else if (await deps.insert(row)) {
      fresh.added.push(entry);
      if (!category) {
        fresh.category_review.push(handle);
        report.review_items.push({
          kind: "category",
          message: `Added without a category, because no rule matches the provider's section "${facts.section?.name ?? "not stated"}".`,
          url: row.url,
          test_name: row.test_name,
        });
      }
    } else fail(handle, "catalogue insert failed");
  }
  return report;
}
