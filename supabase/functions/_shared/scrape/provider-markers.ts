// Biomarker lists read from what a provider itself publishes, for listings
// whose stored list is empty. Nothing here guesses: a list is returned only
// when it accounts for the provider's advertised marker count, and callers
// set biomarkers_not_stated when no list can be shown.
//
// Imports only the shared HTML text helper, so Deno tests can load it.
import type { BiomarkerNames } from "./biomarker-names.ts";
import { htmlToText } from "./html.ts";
import type { CountQualifier, PublishedMarkers } from "./review-items.ts";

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
    const last =
      index === segments.length - 1 ||
      QUALIFIER.test(segments[index + 1] ?? "");
    items.push(...(last ? splitTopLevel(segment, /^\s+and\s+/) : [segment]));
  }
  return items
    .map((item) =>
      // "NAD+ (the oxidised form)" and "the NAD+ to NADH ratio".
      tidyMarker(
        item.replace(/^the\s+/i, "").replace(/\s*\(the\s[^()]*\)\s*$/i, ""),
      ),
    )
    .filter(Boolean);
}

/** Capitalises a leading all-lower-case word; leaves eGFR, hCG, hs-CRP, p-Tau alone. */
export function tidyMarker(raw: string): string {
  const text = raw
    .replace(/\s+/g, " ")
    .replace(/[.:]+$/, "")
    .trim();
  const first = /^(?![a-z]{1,2}-[A-Z])[a-z]+(?=[\s\-(:]|$)/.exec(text)?.[0];
  if (!first || text.length < 2) return text;
  return first.charAt(0).toUpperCase() + text.slice(1);
}

const plain = (html: string): string =>
  htmlToText(html).replace(/\s+/g, " ").trim();

/** A "Label: value" line from Goodbody's Key facts list, as plain text. */
export function goodbodyFact(bodyHtml: string, labels: RegExp): string | null {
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

const MEASURES = /^(?:measures|markers|reports)$/i;
const COUNT_WORDS = [
  "zero",
  "one",
  "two",
  "three",
  "four",
  "five",
  "six",
  "seven",
  "eight",
  "nine",
  "ten",
  "eleven",
  "twelve",
];
/** "11 markers: ", "nine parameters: ", "15: " before the names. */
const LEADING_COUNT =
  /^(?:\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:(?:bio)?markers?|parameters?)?\s*:\s*/i;

/** The number a key fact opens with: "19, listed below", "nine parameters: ...". */
function openingCount(fact: string): number | null {
  const raw =
    /^(\d{1,4}|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\s*(?:(?:bio)?markers?|parameters?)?\s*[:,]/i.exec(
      fact,
    )?.[1] ?? "";
  if (!raw) return null;
  const word = COUNT_WORDS.indexOf(raw.toLowerCase());
  const count = word >= 0 ? word : Number(raw);
  return count > 0 ? count : null;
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
  const fact = goodbodyFact(bodyHtml, MEASURES);
  if (!fact)
    return { list: null, reason: "the page has no Measures or Markers line" };
  const text = (fact.split(";")[0] ?? "").replace(LEADING_COUNT, "");
  if (/^\d+\s*,?\s*(?:grouped|listed) below/i.test(text)) {
    const table = areaTable(bodyHtml);
    if (!table) return { list: null, reason: "marker table not found" };
    if (
      advertised !== null &&
      table.named.length + table.unnamed === advertised
    )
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

/** What a listing's list holds: the wording cards use beside the number. */
export type MeasurementType =
  | "biomarkers"
  | "cancers"
  | "allergens"
  | "conditions"
  | "foods"
  | "foods_and_drinks";

/**
 * How the provider qualifies its number ("Up to 150 data points", "Over 45
 * biomarkers"), or null when it states the number alone. `before` is the text
 * that runs up to the number.
 */
export function countQualifier(before: string): CountQualifier | null {
  const said = /\b(up to|over|more than|at least|a minimum of)\s*$/i
    .exec(before)?.[1]
    ?.toLowerCase();
  if (!said) return null;
  if (said === "up to") return "up to";
  return said === "over" || said === "more than" ? "over" : "at least";
}

/** "200 foods and drinks" or "286 foods", the number and unit as stated. */
export function foodsCounted(
  text: string,
): { count: number; measures: "foods" | "foods_and_drinks" } | null {
  const match = /\b(\d{2,4})\s+foods(\s+and\s+drinks)?\b/i.exec(text);
  return match
    ? {
        count: Number(match[1]),
        measures: match[2] ? "foods_and_drinks" : "foods",
      }
    : null;
}

/**
 * Everything a Goodbody page says it measures. `storedCount` is the count we
 * hold: it stands in for a number the page does not state. With no number at
 * all, a list is used only when the library knows every name in it, so prose
 * never becomes a marker.
 */
export function goodbodyPublished(
  bodyHtml: string | null | undefined,
  storedCount: number | null,
  names: BiomarkerNames | null,
): {
  markers: PublishedMarkers;
  measures: MeasurementType;
  foodCount?: number;
} {
  const none = (reason: string, count: number | null = null) => ({
    list: null,
    count,
    reason,
  });
  if (!bodyHtml)
    return {
      markers: none("the provider publishes no description"),
      measures: "biomarkers",
    };
  const fact = goodbodyFact(bodyHtml, MEASURES);
  if (fact) {
    const stated = openingCount(fact);
    const parsed = parseGoodbodyMarkers(bodyHtml, stated ?? storedCount);
    if (parsed.list)
      return {
        markers: { list: parsed.list, count: stated, reason: "" },
        measures: "biomarkers",
      };
    if (stated === null) {
      const listed = splitMarkerList(fact.split(";")[0] ?? "");
      if (
        names &&
        listed.length > 0 &&
        listed.every((name) => names.resolve(name) !== null)
      )
        return {
          markers: { list: listed, count: null, reason: "" },
          measures: "biomarkers",
        };
    }
    return {
      markers: none(
        stated === null
          ? "the page describes what is measured but does not itemise it"
          : `the page states ${stated} biomarkers but its list does not add up to that`,
        stated,
      ),
      measures: "biomarkers",
    };
  }
  const screens = goodbodyFact(bodyHtml, /^screens for$/i);
  if (screens) {
    const listed = splitMarkerList(screens.split(";")[0] ?? "");
    if (
      listed.length > 0 &&
      listed.every((name) => /syndrome|trisomy|disease|disorder/i.test(name))
    )
      return {
        markers: { list: listed, count: listed.length, reason: "" },
        measures: "conditions",
      };
    return {
      markers: none(
        "the page describes what it screens for but does not itemise it",
      ),
      measures: /\bcancers?\b/i.test(screens) ? "cancers" : "conditions",
    };
  }
  const allergens = /^(\d{1,4})\s+(?:individual\s+)?allergens\b/i.exec(
    goodbodyFact(bodyHtml, /^tests$/i) ?? "",
  )?.[1];
  if (allergens)
    return {
      markers: none(
        "the page counts the allergens but does not name each one",
        Number(allergens),
      ),
      measures: "allergens",
    };
  // After the allergens: an allergy test says how many of them are foods.
  const foods = foodsCounted(goodbodyFact(bodyHtml, /^tests$/i) ?? "");
  if (foods)
    return {
      markers: none("the page counts foods, not biomarkers"),
      measures: foods.measures,
      foodCount: foods.count,
    };
  return {
    markers: none("the page has no Measures or Markers line"),
    measures: "biomarkers",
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
