// Reads London Medical Laboratory's shop: which products it lists, and what
// one product page states. The price, name and description come from the
// page's own product record (schema.org JSON-LD).
//
// Nothing is guessed. What a page does not state stays null.
import { clinicianReview } from "./clinician-review.ts";
import {
  bloodSampleType,
  type CollectionRoutes,
  type FeeColumns,
  ownDrawFee,
} from "./collection-routes.ts";
import { descriptionFromHtml } from "./description.ts";
import {
  decodeEntities,
  htmlToText,
  JSON_LD_SCRIPT,
  scriptBodies,
} from "./html.ts";
import { productPicture } from "./listing-image.ts";
import type { MeasurementType } from "./provider-markers.ts";
import { resultTimeFromPage } from "./result-time.ts";
import type { PublishedMarkers } from "./review-items.ts";

export const LML_ORIGIN = "https://www.londonmedicallaboratory.com";
/** The shop's list of every product. The site has no sitemap. */
export const LML_LIST_URL = `${LML_ORIGIN}/product-category/all`;
export const LML_SECTIONS_URL = `${LML_ORIGIN}/product-category/list`;

/** The product part of an address, lower case, or null for another page. */
export function lmlHandle(url: string | null | undefined): string | null {
  try {
    const parsed = new URL(url ?? "", LML_ORIGIN);
    if (parsed.hostname.replace(/^www\./, "") !== "londonmedicallaboratory.com")
      return null;
    return (
      /^\/product\/([^/]+)\/?$/i.exec(parsed.pathname)?.[1]?.toLowerCase() ??
      null
    );
  } catch {
    return null;
  }
}

/** Product addresses on a shop page. The provider's own capitals are kept. */
export function lmlProductUrls(html: string): string[] {
  const urls = new Map<string, string>();
  for (const match of html.matchAll(/href="([^"#?]*\/product\/[^"#?]+)"/gi)) {
    const handle = lmlHandle(match[1]);
    if (handle && !urls.has(handle))
      urls.set(handle, new URL(match[1] ?? "", LML_ORIGIN).href);
  }
  return [...urls.values()];
}

export interface LmlSection {
  key: string;
  label: string;
  url: string;
}

/** The shop's sections, in its own order, without the one that lists all. */
export function lmlSections(html: string): LmlSection[] {
  return [
    ...html.matchAll(
      /<a\b[^>]*href="(\/product-category\/([a-z0-9-]+))"[^>]*>([\s\S]*?)<\/a>/gi,
    ),
  ]
    .map((match) => ({
      key: (match[2] ?? "").toLowerCase(),
      label: htmlToText(match[3] ?? "").replace(/\s*\(\d+\)\s*$/, ""),
      url: new URL(match[1] ?? "", LML_ORIGIN).href,
    }))
    .filter((section) => section.key !== "all" && section.key !== "list");
}

export interface LmlProduct {
  name: string;
  price: number | null;
  /** Always null: the product record holds one price, and no was price. */
  wasPrice: null;
  inStock: boolean | null;
  routes: CollectionRoutes;
  fee: FeeColumns;
  sample: string | null;
  turnaround: string | null;
  description: string | null;
  markers: PublishedMarkers;
  /** "allergens" when the page itemises the allergens it tests. */
  measures: MeasurementType;
  /** What the page says about a clinician reviewing the results. */
  reviewed: boolean | null;
  imageUrl: string | null;
}

type Json = Record<string, unknown>;
const isObject = (value: unknown): value is Json =>
  value !== null && typeof value === "object" && !Array.isArray(value);

/** The page's product record. Raw line breaks inside its text are allowed. */
function productRecord(html: string): Json | null {
  for (const script of scriptBodies(html, JSON_LD_SCRIPT)) {
    try {
      const parsed: unknown = JSON.parse(
        // eslint-disable-next-line no-control-regex -- JSON does not allow raw line breaks
        script.replace(/[\u0000-\u001f]+/g, " "),
      );
      if (isObject(parsed) && parsed["@type"] === "Product") return parsed;
    } catch {
      // A script that does not parse carries nothing we read.
    }
  }
  return null;
}

/** "+£35.00" in the block of one collection option, or undefined. */
function optionExtra(text: string, title: string): number | undefined {
  const start = text.indexOf(title);
  if (start < 0) return undefined;
  const rest = text.slice(start + title.length);
  const end = OPTION_TITLES.map((other) => rest.indexOf(other))
    .filter((index) => index >= 0)
    .reduce((nearest, index) => Math.min(nearest, index), rest.length);
  const amount = /\+\s*£\s*(\d+(?:\.\d{2})?)/.exec(rest.slice(0, end))?.[1];
  return amount === undefined ? undefined : Number(amount);
}
const OPTION_TITLES = ["Royal Mail", "At Home Phlebotomy", "Onsite Test"];

/** The markers each group window lists, checked against the group's number. */
function lmlMarkers(html: string, text: string): PublishedMarkers {
  const stated = /(\d{1,4}) health indicators? tested/i.exec(text)?.[1];
  const count = stated ? Number(stated) : null;
  const list: string[] = [];
  const seen = new Set<string>();
  let groups = 0;
  for (const window of html.split(/<h5 class="modal-title">/i).slice(1)) {
    const inGroup = /^[^<]*\((\d+) Biomarkers?\)/i.exec(window)?.[1];
    if (!inGroup) continue;
    groups++;
    for (const heading of window.matchAll(
      /<h3\b[^>]*class="[^"]*\baccordion-header\b[^"]*"[^>]*>([\s\S]*?)<\/h3>/gi,
    )) {
      const name = htmlToText(heading[1] ?? "");
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      list.push(name);
    }
  }
  if (groups === 0 || list.length === 0)
    return {
      list: null,
      count,
      reason: "the page does not itemise what is measured",
    };
  if (count !== null && list.length !== count)
    return {
      list: null,
      count,
      reason: `the page states ${count} health indicators but names ${list.length}`,
    };
  return { list, count, reason: "" };
}

/**
 * The allergens an allergy panel itemises under "What allergens are tested
 * for?": a paragraph for each group's name, then one with its allergens. The
 * page counts more than it names ("295 allergens", 170 names), because several
 * molecules of one source are tested. Null on every other page.
 */
function lmlAllergens(html: string, text: string): PublishedMarkers | null {
  const section =
    /<h3\b[^>]*>\s*What allergens are tested for\?\s*<\/h3>([\s\S]*?)(?=<h[1-3]\b|$)/i.exec(
      html,
    )?.[1];
  if (!section) return null;
  const list: string[] = [];
  const seen = new Set<string>();
  for (const group of section.matchAll(
    /<p\b[^>]*>\s*<strong>[\s\S]*?<\/strong>\s*<\/p>\s*<p\b[^>]*>([\s\S]*?)<\/p>/gi,
  )) {
    // "Corn, cereal" is one name: each allergen starts with a capital.
    for (const entry of htmlToText(group[1] ?? "").split(/,(?!\s*[a-z])\s*/)) {
      const name = entry.trim();
      const key = name.toLowerCase();
      if (!name || seen.has(key)) continue;
      seen.add(key);
      list.push(name);
    }
  }
  const stated = /\b(\d{1,4}) allergens\b/i.exec(text)?.[1];
  return list.length > 0
    ? { list, count: stated ? Number(stated) : null, reason: "" }
    : null;
}

/** "Results available 30 days after receipt" beats the badge on every page. */
function lmlTurnaround(text: string): string | null {
  const own =
    /\bresults (?:are )?available (?:within )?(\d{1,3}) (working )?days? after\b/i.exec(
      text,
    );
  if (own) return `Results in ${own[1]} ${own[2] ? "working " : ""}days`;
  if (/\bnext day results\b/i.test(text)) return "Next day results";
  return resultTimeFromPage(text);
}

/**
 * The sample the options take. The shop's home kit is a finger-prick kit
 * unless the page asks for saliva. Two sexual health tests need "a blood sample
 * and a self-swab" or "a blood and urine sample", and the sample says both. Any
 * other mention of a swab or urine is left as not stated: the options alone
 * cannot say it.
 */
const SECOND_SAMPLE: ReadonlyArray<[RegExp, string]> = [
  [/\bblood(?: sample)? and (?:a )?(?:self-)?swab\b/i, "a swab"],
  [/\bblood(?: sample)? and (?:a )?urine sample\b/i, "urine"],
];

function lmlSample(
  routes: CollectionRoutes,
  description: string,
  text: string,
): string | null {
  const blood = bloodSampleType(routes);
  const second = SECOND_SAMPLE.find(([words]) => words.test(description))?.[1];
  if (second && blood)
    return `${blood.replace(/venous$/i, "$& blood")}, and ${second}`;
  if (/\bswab\b|\burine sample\b/i.test(description)) return null;
  if (routes.kit !== undefined && /\bsaliva sample\b/i.test(text))
    return "Saliva";
  return blood;
}

/** Reads a product page, or null when it carries no product record. */
export function readLmlProduct(html: string): LmlProduct | null {
  const record = productRecord(html);
  const name = record?.["name"];
  if (!record || typeof name !== "string" || !name.trim()) return null;
  const offer = isObject(record["offers"]) ? record["offers"] : {};
  const price = Number(offer["price"]);
  const currency = offer["priceCurrency"];
  const availability = offer["availability"];
  const description = record["description"];
  const text = htmlToText(html);
  const routes: CollectionRoutes = {};
  const kit = optionExtra(text, "Royal Mail");
  const nurse = optionExtra(text, "At Home Phlebotomy");
  const clinic = optionExtra(text, "Onsite Test");
  if (kit !== undefined) routes.kit = kit;
  if (clinic !== undefined) routes.clinic = clinic;
  if (nurse !== undefined) routes.nurse = nurse;
  const allergens = lmlAllergens(html, text);
  const own = typeof description === "string" ? htmlToText(description) : "";
  const image =
    /<img\b[^>]*\bid="main-image"[^>]*\bsrc="(https:\/\/[^"]+)"/i.exec(
      html,
    )?.[1];
  return {
    name: decodeEntities(name).replace(/\s+/g, " ").trim(),
    price:
      Number.isFinite(price) && price > 0 && (currency ?? "GBP") === "GBP"
        ? price
        : null,
    wasPrice: null,
    inStock:
      typeof availability === "string"
        ? /(?:InStock|PreOrder|BackOrder)$/i.test(availability)
        : null,
    routes,
    fee: ownDrawFee(routes),
    sample: lmlSample(routes, own, text),
    turnaround: lmlTurnaround(text),
    // The product record's own text. A few words are a label, not a description.
    description:
      own.length > 20 && typeof description === "string"
        ? descriptionFromHtml(description)
        : null,
    markers: allergens ?? lmlMarkers(html, text),
    measures: allergens ? "allergens" : "biomarkers",
    // The page's own line, such as "Includes doctors analysis".
    reviewed: clinicianReview(text),
    // The product's main picture, unless its name says it is a logo.
    imageUrl: productPicture(image ? decodeEntities(image) : null),
  };
}
