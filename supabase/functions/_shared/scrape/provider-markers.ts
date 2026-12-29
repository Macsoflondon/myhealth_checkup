// Biomarker lists read from what a provider itself publishes, for listings
// whose stored list is empty. Nothing here guesses: a list is returned only
// when it accounts for the provider's advertised marker count, and callers
// set biomarkers_not_stated when no list can be shown.
//
// Imports only the shared HTML text helper, so Deno tests can load it.
import { htmlToText } from "./html.ts";

export interface MarkerParse {
  /** Individual markers as the provider names them, or null when none can be shown. */
  list: string[] | null;
  /** Why: for the run's review notes. */
  reason: string;
}

const QUALIFIER =
  /^(?:reported|all\b|interpreted|combined|the\b|without|plus\b|of which|every\b|each\b)/i;

/** Splits on a separator only outside parentheses. */
function splitTopLevel(text: string, separator: RegExp): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i] ?? "";
    if (ch === "(") depth++;
    else if (ch === ")") depth = Math.max(0, depth - 1);
    if (depth === 0) {
      const match = separator.exec(text.slice(i));
      if (match && match.index === 0) {
        parts.push(current);
        current = "";
        i += match[0].length - 1;
        continue;
      }
    }
    current += ch;
  }
  parts.push(current);
  return parts.map((part) => part.trim()).filter(Boolean);
}

/** "a, b and c" as items. Stops at a trailing remark such as "reported in". */
export function splitMarkerList(text: string): string[] {
  const items: string[] = [];
  const segments = splitTopLevel(text, /^,\s*/);
  for (const [index, segment] of segments.entries()) {
    if (index > 0 && QUALIFIER.test(segment)) break;
    const last = index === segments.length - 1 ||
      QUALIFIER.test(segments[index + 1] ?? "");
    items.push(...(last ? splitTopLevel(segment, /^\s+and\s+/) : [segment]));
  }
  return items.map(tidyMarker).filter(Boolean);
}

/** Capitalises a leading all-lower-case word; leaves eGFR, hCG, hs-CRP, p-Tau alone. */
export function tidyMarker(raw: string): string {
  const text = raw.replace(/\s+/g, " ").replace(/[.:]+$/, "").trim();
  const first = /^(?![a-z]{1,2}-[A-Z])[a-z]+(?=[\s\-(:]|$)/.exec(text)?.[0];
  if (!first || text.length < 2) return text;
  return first.charAt(0).toUpperCase() + text.slice(1);
}

const plain = (html: string): string =>
  htmlToText(html).replace(/\s+/g, " ").trim();

function keyFact(bodyHtml: string, labels: RegExp): string | null {
  for (const match of bodyHtml.matchAll(
    /<li>\s*<strong>\s*([^<:]+):\s*<\/strong>([\s\S]*?)<\/li>/gi,
  )) {
    if (labels.test((match[1] ?? "").trim())) return plain(match[2] ?? "");
  }
  return null;
}

/** The "Area | Markers" table Goodbody uses for its larger panels. */
function areaTable(
  bodyHtml: string,
): { named: string[]; unnamed: number } | null {
  for (const table of bodyHtml.matchAll(/<table[\s\S]*?<\/table>/gi)) {
    const rows = [...table[0].matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)].map(
      (row) =>
        [...(row[1] ?? "").matchAll(/<t[hd][^>]*>([\s\S]*?)<\/t[hd]>/gi)].map(
          (cell) => plain(cell[1] ?? ""),
        ),
    );
    const header = rows[0];
    if (!header || header.length !== 2 || !/^markers$/i.test(header[1] ?? ""))
      continue;
    const named: string[] = [];
    let unnamed = 0;
    for (const row of rows.slice(1)) {
      let cell = row[1] ?? "";
      // "…platelets and the 11 related indices": counted, never named.
      const related = /\s+and the (\d+) related indices$/i.exec(cell);
      if (related) {
        unnamed += Number(related[1]);
        cell = cell.slice(0, related.index);
      }
      named.push(...splitMarkerList(cell));
    }
    return { named, unnamed };
  }
  return null;
}

/**
 * Goodbody product description: the "Measures:" or "Markers:" key fact, or
 * the "Area | Markers" table when the key fact only gives a number.
 * `advertised` is the stored biomarker_count the provider states.
 */
export function parseGoodbodyMarkers(
  bodyHtml: string | null | undefined,
  advertised: number | null,
): MarkerParse {
  if (!bodyHtml) return { list: null, reason: "no description in the feed" };
  const fact = keyFact(bodyHtml, /^(?:measures|markers|reports)$/i);
  if (!fact)
    return { list: null, reason: "the page has no Measures or Markers line" };
  const text = (fact.split(";")[0] ?? "").replace(/^\d+\s*(?:markers)?\s*:\s*/i, "");
  if (/^\d+\s*,?\s*(?:grouped|listed) below/i.test(text)) {
    const table = areaTable(bodyHtml);
    if (!table) return { list: null, reason: "marker table not found" };
    if (advertised !== null && table.named.length + table.unnamed === advertised)
      return {
        list: table.named,
        reason: table.unnamed
          ? `${table.named.length} named, ${table.unnamed} counted but not named by the provider`
          : "marker table",
      };
    return {
      list: null,
      reason: `marker table names ${table.named.length} of ${advertised ?? "an unstated number of"} markers`,
    };
  }
  const items = splitMarkerList(text);
  if (items.length === 0) return { list: null, reason: "empty Measures line" };
  if (advertised === 1 && items.length > 1) {
    // One reported result described in parts, such as a blood group.
    const single = tidyMarker(
      (text.split(/,\s*(?:reported|all|interpreted|the)\b/i)[0] ?? text)
        .replace(/\s*\([^)]*\)/g, "")
        .trim(),
    );
    return { list: [single], reason: "single result described in parts" };
  }
  if (advertised !== null && items.length === advertised)
    return { list: items, reason: "Measures line" };
  return {
    list: null,
    reason: `Measures line names ${items.length} item(s), the provider states ${advertised ?? "no count"}`,
  };
}

/** Clinilabs marks one-analyte products with the product type "Single Marker". */
const CLINILABS_SINGLE_OVERRIDES: Readonly<Record<string, string>> = {
  // The page says the test "looks for IgG and IgM antibodies to the parasite".
  "toxoplasmosis-blood-test": "Toxoplasma gondii IgG and IgM antibodies",
};

export function clinilabsSingleMarker(product: {
  handle: string;
  title: string;
  product_type?: string | null;
}): string | null {
  if ((product.product_type ?? "").trim().toLowerCase() !== "single marker")
    return null;
  const override = CLINILABS_SINGLE_OVERRIDES[product.handle];
  if (override) return override;
  const analyte = product.title
    .replace(/\s+(?:blood\s+)?test$/i, "")
    .replace(/\s+/g, " ")
    .trim();
  return analyte.length >= 2 && analyte.length <= 80 ? analyte : null;
}
