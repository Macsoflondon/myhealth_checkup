import { countLabel } from "@/lib/count-label";
import { describeBiomarkers } from "@/lib/resolve-test-fields";
import {
  normalizeBiomarkers,
  type BiomarkerListInput,
} from "@/utils/normalize-biomarkers";

export interface MeasurementNoun {
  singular: string;
  plural: string;
  /** The small caption under the count on a test card. */
  caption: string;
}

/** What a test's headline count counts, from the provider's own data. */
export function measurementNoun(
  measurementType?: string | null,
  category?: string | null,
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
  if (type === "allergens" || /allerg/i.test(category || ""))
    return { singular: "allergen", plural: "allergens", caption: "Allergens" };
  return { singular: "biomarker", plural: "biomarkers", caption: "Measured" };
}

/** The words a provider puts before its number, as the listing stores them. */
const QUALIFIERS: Readonly<Record<string, string>> = {
  "up to": "Up to",
  over: "Over",
  "at least": "At least",
};

/**
 * The provider's own words for a count that a bare number would misstate: "Up
 * to 150 biomarkers", "Over 45 biomarkers", "200 foods and drinks". Null for
 * every other test, whose number stands as it is.
 */
export function countWording(row: {
  biomarker_count?: unknown;
  biomarker_count_qualifier?: unknown;
  measurement_type?: unknown;
  food_count?: unknown;
}): string | null {
  const foods = Number(row.food_count ?? 0);
  if (foods > 0)
    return row.measurement_type === "foods_and_drinks"
      ? countLabel(foods, "food or drink", "foods and drinks")
      : countLabel(foods, "food");
  const count = Number(row.biomarker_count ?? 0);
  const before = QUALIFIERS[String(row.biomarker_count_qualifier ?? "")];
  if (!before || !(count > 0)) return null;
  const type =
    typeof row.measurement_type === "string" ? row.measurement_type : null;
  const noun = measurementNoun(type);
  return `${before} ${countLabel(count, noun.singular, noun.plural)}`;
}

export interface MeasuredRow {
  /** The provider's own words for its count: see countWording. */
  count_label?: string | null;
  biomarker_count?: number | null;
  biomarkers_list?: unknown;
  measurement_type?: string | null;
  category?: string | null;
}

/**
 * The words for what a listed test measures, the same on every surface:
 * "51 biomarkers", "Up to 150 biomarkers", "18 cancer types", or the provider's own entries when it
 * lists a panel it has not itemised. Null when the provider publishes neither
 * a count nor a list, so each surface can say that in its own words.
 */
export function measuredLabel(row: MeasuredRow): string | null {
  if (row.count_label) return row.count_label;
  const described = describeBiomarkers(row);
  if (
    described.count === null &&
    normalizeBiomarkers(row.biomarkers_list as BiomarkerListInput).length > 0
  )
    return described.label;
  const count = row.biomarker_count;
  if (count == null || count <= 0) return null;
  const noun = measurementNoun(row.measurement_type, row.category);
  return countLabel(count, noun.singular, noun.plural);
}
