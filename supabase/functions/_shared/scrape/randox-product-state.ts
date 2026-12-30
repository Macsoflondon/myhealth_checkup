// Randox product pages embed the product's own record in the page state
// (`service-details` for clinic tests, `htk-details` for home kits). The same
// page also embeds cross-sell records ("interested_services", upgrade and
// downgrade options), each with its own description. Reading the product's
// description from its own record stops a longer cross-sell description being
// stored against the wrong test (AMH Test carried Everywoman Complete's text
// until 19/12/2026). Pure: no Deno or network APIs, shared with the app tests.

import { decodeEntities, decodeProviderText } from "./html.ts";

const STATE_RE = /<script[^>]*\bid="ng-state"[^>]*>([\s\S]*?)<\/script>/i;
const PRODUCT_KEYS = ["service-details", "htk-details"] as const;
const MIN_LENGTH = 40;
const MAX_LENGTH = 4000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** The product's own record from the page state, or null when absent. */
export function parseRandoxProductRecord(
  html: string,
): Record<string, unknown> | null {
  const match = html.match(STATE_RE);
  if (!match || !match[1]) return null;
  let state: unknown;
  try {
    state = JSON.parse(match[1]);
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
  const text = decodeProviderText(raw).replace(/\s+/g, " ").trim();
  return text.length > MIN_LENGTH ? text.slice(0, MAX_LENGTH) : null;
}

/** What a Randox product page states about its own product. */
export interface RandoxProduct {
  name: string;
  price: number | null;
  /** False when Randox marks it out of stock, null when it does not say. */
  inStock: boolean | null;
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
  const soldOut = record["out_of_stock"];
  return {
    name: decodeEntities(name).replace(/\s+/g, " ").trim(),
    price: Number.isFinite(price) && price > 0 ? price : null,
    inStock: typeof soldOut === "boolean" ? !soldOut : null,
  };
}
