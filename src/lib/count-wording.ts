// How a count is worded, in the provider's own terms. Relative imports only:
// the MCP server's bundle (src/lib/mcp) reads this file too.
import { countLabel } from "./count-label";

export interface MeasurementNoun {
  singular: string;
  plural: string;
  /** The small caption under the count on a test card. */
  caption: string;
}

/**
 * What a test's headline count counts, from the listing's measurement_type
 * alone. The category says nothing about it: until 31/12/2026 every test under
 * Allergy counted allergens, so "Total IgE" read "1 allergen" on a card and a
 * lactose test's two gene variants "2 allergens", while the test's own page
 * said biomarkers.
 */
export function measurementNoun(
  measurementType?: string | null,
): MeasurementNoun {
  const type = (measurementType || "").toLowerCase();
  if (type === "cancers")
    return {
      singular: "cancer type",
      plural: "cancer types",
      caption: "Screened for",
    };
  if (type === "conditions")
    return {
      singular: "condition",
      plural: "conditions",
      caption: "Screened for",
    };
  if (type === "allergens")
    return { singular: "allergen", plural: "allergens", caption: "Allergens" };
  if (type === "foods")
    return { singular: "food", plural: "foods", caption: "Tested" };
  if (type === "foods_and_drinks")
    return {
      singular: "food or drink",
      plural: "foods and drinks",
      caption: "Tested",
    };
  return { singular: "biomarker", plural: "biomarkers", caption: "Measured" };
}

/** The words a provider puts before its number, as the listing stores them. */
const QUALIFIERS: Readonly<Record<string, string>> = {
  "up to": "Up to",
  over: "Over",
  "at least": "At least",
};

/**
 * The same for a row whose read did not ask for the type. The listing's words
 * for the count carry the unit, so they say it.
 */
export function measuredNoun(row: {
  measurement_type?: string | null;
  count_label?: string | null;
}): MeasurementNoun {
  const words = row.count_label ?? "";
  if (row.measurement_type || !statesACount(words))
    return measurementNoun(row.measurement_type);
  const unit = words.toLowerCase().replace(/^.*?\d[\d,]* /, "");
  return measurementNoun(
    /^foods? (?:and|or)/.test(unit)
      ? "foods_and_drinks"
      : /^(cancer|condition|allergen|food)/.exec(unit)?.[1]?.concat("s"),
  );
}

const COUNT_WORDS =
  /^(?:(?:up to|over|at least) )?\d[\d,]* (?:biomarkers?|allergens?|cancer types?|conditions?|foods?|foods? (?:and|or) drinks?)$/i;

/**
 * Whether a count label is one countWording can give, so there is a number
 * behind it. Any other label is the listing's words for a panel nobody has
 * itemised ("Full Blood Count + ESR", "20 Individual Allergens"), which count
 * nothing.
 */
export const statesACount = (words: string): boolean => COUNT_WORDS.test(words);

/**
 * The provider's own words for a count that a bare number would misstate: "Up
 * to 150 biomarkers", "Over 45 biomarkers", "200 foods and drinks", "18 cancer
 * types". Null for every other test: its number counts biomarkers and stands
 * as it is. A surface that is given no unit of its own shows these words, so
 * the unit is the same on all of them.
 */
export function countWording(row: {
  biomarker_count?: unknown;
  biomarker_count_qualifier?: unknown;
  measurement_type?: unknown;
  food_count?: unknown;
}): string | null {
  const type =
    typeof row.measurement_type === "string" ? row.measurement_type : null;
  const foods = Number(row.food_count ?? 0);
  if (foods > 0) {
    const eaten = measurementNoun(
      type === "foods_and_drinks" ? "foods_and_drinks" : "foods",
    );
    return countLabel(foods, eaten.singular, eaten.plural);
  }
  const count = Number(row.biomarker_count ?? 0);
  if (!(count > 0)) return null;
  // A count of biomarkers on a food test is not its count of foods.
  const noun = measurementNoun(type?.startsWith("foods") ? null : type);
  const words = countLabel(count, noun.singular, noun.plural);
  const before = QUALIFIERS[String(row.biomarker_count_qualifier ?? "")];
  if (before) return `${before} ${words}`;
  return noun.plural === "biomarkers" ? null : words;
}
