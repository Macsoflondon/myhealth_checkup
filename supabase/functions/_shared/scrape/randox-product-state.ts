// Randox product pages embed the product's own record in the page state
// (`service-details` for clinic tests, `htk-details` for home kits). The same
// page also embeds cross-sell records ("interested_services", upgrade and
// downgrade options), each with its own description. Reading the product's
// description from its own record stops a longer cross-sell description being
// stored against the wrong test (AMH Test carried Everywoman Complete's text
// until 19/12/2026). Pure: no Deno or network APIs, shared with the app tests.

import { randoxIncluded } from "./biomarkerParsers.ts";
import { descriptionFromText } from "./description.ts";
import { decodeEntities, NG_STATE_SCRIPT, scriptBodies } from "./html.ts";
import { statedTime, timeWords } from "./result-time.ts";
import { countQualifier } from "./provider-markers.ts";
import type { CountQualifier, PublishedMarkers } from "./review-items.ts";

const PRODUCT_KEYS = ["service-details", "htk-details"] as const;
const MIN_LENGTH = 40;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The product's own record from the page state, or null when absent. */
export function parseRandoxProductRecord(
  html: string,
): Record<string, unknown> | null {
  const [text] = scriptBodies(html, NG_STATE_SCRIPT);
  if (!text) return null;
  let state: unknown;
  try {
    state = JSON.parse(text);
  } catch {
    return null;
  }
  if (!isRecord(state)) return null;
  for (const key of PRODUCT_KEYS) {
    const record = state[key];
    if (isRecord(record)) return record;
  }
  return null;
}

/**
 * The description Randox publishes for this product itself, verbatim apart
 * from collapsed whitespace. Null when the page has no product record or the
 * record's description is too short to be a description.
 */
export function parseRandoxOwnDescription(html: string): string | null {
  const record = parseRandoxProductRecord(html);
  const raw = record?.["description"];
  if (typeof raw !== "string") return null;
  // The record is JSON, yet Randox writes "&amp;" in three of its texts.
  const text = descriptionFromText(raw);
  return text && text.length > MIN_LENGTH ? text : null;
}

/**
 * "Up to 150 data points", "Over 45 biomarkers measured", "Measures 8 key
 * hormones", "113 genes analysed", "14 common STIs tested". Not "plus 6
 * supporting hormones": that number leaves out the ones named before it.
 */
const STATED_NUMBER =
  /(?<!\bplus\s)\b(\d{1,4})\s+(?:[a-z]+\s+){0,3}?(?:data points?|biomarkers?|markers?|hormones?|genes?|variants?|pathogens?|STIs?|vitamins)\b/i;

/** The number of markers the product's own selling points state, or null. */
function statedNumber(
  record: Record<string, unknown>,
): { count: number; qualifier: CountQualifier | null } | null {
  const points = record["service_points"];
  for (const point of Array.isArray(points) ? points : []) {
    const text = isRecord(point) ? point["text"] : null;
    const match = typeof text === "string" ? STATED_NUMBER.exec(text) : null;
    const count = Number(match?.[1]);
    if (match && count > 0)
      return {
        count,
        qualifier: countQualifier(match.input.slice(0, match.index)),
      };
  }
  return null;
}

/**
 * What the product's own record says it measures. Randox marks each entry of
 * "What's included" as a marker or as a panel. A panel ("Iron Status", "Heart
 * Health") is a heading, never a biomarker. The one exception is a test of a
 * single thing whose only entry is the name it is sold under: AMH Test, "AMH".
 */
function publishedMarkers(
  record: Record<string, unknown>,
  name: string,
): PublishedMarkers {
  const { biomarkers, panels } = randoxIncluded(record["whats_included"]);
  const stated = statedNumber(record);
  const count = stated?.count ?? null;
  const qualifier = stated?.qualifier ?? null;
  if (biomarkers.length > 0)
    return { list: biomarkers, count, qualifier, reason: "" };
  const [only] = panels;
  if (
    panels.length === 1 &&
    only &&
    name.replace(/\s+(?:blood\s+)?test$/i, "").toLowerCase() ===
      only.toLowerCase()
  )
    return { list: [only], count, qualifier, reason: "" };
  return panels.length > 0
    ? {
        list: null,
        count,
        qualifier,
        reason: "the page names panels, not biomarkers",
        namesNone: true,
      }
    : {
        list: null,
        count,
        qualifier,
        reason: "the page does not itemise what is measured",
      };
}

/**
 * Sentences that hold a time and are not the product's result time: part of
 * the results ("Some results are available in as little as 6 hours"), and when
 * Randox will phone to arrange a consultation ("We will contact you within 6
 * weeks to arrange your results consultation").
 */
const NOT_THE_RESULT_TIME =
  /\bsome results\b|\bas little as\b|\bcontact you\b|\bconsultation\b/i;
const ABOUT_RESULTS = /\bresults\b/i;

/** "Results typically within 24 hours" from one sentence, or null. */
function resultSentence(sentence: string): string | null {
  if (!ABOUT_RESULTS.test(sentence) || NOT_THE_RESULT_TIME.test(sentence))
    return null;
  const time = statedTime(sentence.slice(sentence.search(ABOUT_RESULTS)));
  if (!time) return null;
  const usual = /\btypically\b/i.test(sentence) ? "typically " : "";
  const limit = /\b(?:within|up to)\b/i.test(sentence) ? "within" : "in";
  return `Results ${usual}${limit} ${timeWords(time)}`;
}

/**
 * The result time in the product's own record: its selling points first, then
 * its description. Never the page around it, which holds the times of add-ons
 * and other products. A product that states only when Randox makes contact, or
 * nothing, has none.
 */
function resultTime(record: Record<string, unknown>): string | null {
  const points = record["service_points"];
  const texts = [
    ...(Array.isArray(points) ? points : []).map((point) =>
      isRecord(point) ? point["text"] : null,
    ),
    record["description"],
  ];
  const sentences = texts.flatMap((text) =>
    typeof text === "string"
      ? decodeEntities(text).split(/(?<=[.!?])\s+|\n+/)
      : [],
  );
  for (const sentence of sentences) {
    const stated = resultSentence(sentence);
    if (stated) return stated;
  }
  return null;
}

/**
 * True for the page Randox answers, with status 200, for a product it has
 * withdrawn: "Product Not Found. This product has been removed and no longer
 * exists." Its sitemap still lists five of them (31/12/2026).
 */
export const randoxRemoved = (html: string): boolean =>
  /<h1\b[^>]*>\s*Product Not Found\s*<\/h1>/i.test(html);

/** What a Randox product page states about its own product. */
export interface RandoxProduct {
  name: string;
  price: number | null;
  /** The record's own "was_price", or null: Randox writes 0 for none. */
  wasPrice: number | null;
  /** False when Randox marks it out of stock, null when it does not say. */
  inStock: boolean | null;
  markers: PublishedMarkers;
  /** "Results in 2\u20133 working days", or null when the record states none. */
  turnaround: string | null;
}

/**
 * The product's name, price and stock from its own record. Null for a page
 * with no product: Randox's sitemap still lists a few it has withdrawn.
 */
export function readRandoxProduct(html: string): RandoxProduct | null {
  const record = parseRandoxProductRecord(html);
  const name = record?.["name"];
  if (!record || typeof name !== "string" || !name.trim()) return null;
  const price = Number(record["price"]);
  const wasPrice = Number(record["was_price"]);
  const soldOut = record["out_of_stock"];
  const title = decodeEntities(name).replace(/\s+/g, " ").trim();
  return {
    name: title,
    price: Number.isFinite(price) && price > 0 ? price : null,
    wasPrice: Number.isFinite(wasPrice) && wasPrice > 0 ? wasPrice : null,
    inStock: typeof soldOut === "boolean" ? !soldOut : null,
    markers: publishedMarkers(record, title),
    turnaround: resultTime(record),
  };
}
