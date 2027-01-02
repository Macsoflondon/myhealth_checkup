import { countLabel } from "@/lib/count-label";
import { measurementNoun } from "@/lib/count-wording";
import { describeBiomarkers } from "@/lib/resolve-test-fields";
import {
  normalizeBiomarkers,
  type BiomarkerListInput,
} from "@/utils/normalize-biomarkers";

export {
  countWording,
  measuredNoun,
  measurementNoun,
  type MeasurementNoun,
} from "@/lib/count-wording";

export interface MeasuredRow {
  /** The provider's own words for its count: see countWording. */
  count_label?: string | null;
  biomarker_count?: number | null;
  biomarkers_list?: unknown;
  measurement_type?: string | null;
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
  const noun = measurementNoun(row.measurement_type);
  return countLabel(count, noun.singular, noun.plural);
}

/**
 * The heading over the names we hold. When the provider states more than it
 * names, the heading says both, in the provider's own words where it has some:
 * "up to 150" is never shortened to "150".
 */
export function namesHeading({
  noun,
  named,
  stated,
  countLabel: words,
}: {
  /** Plural, e.g. "biomarkers". */
  noun: string;
  named: number;
  stated: number | null | undefined;
  countLabel?: string | null;
}): string {
  const title = `${noun.charAt(0).toUpperCase()}${noun.slice(1)} tested`;
  if (stated == null || stated <= named) return `${title} (${named})`;
  return words
    ? `${title}: ${named} named. The provider states ${inSentence(words)}`
    : `${title}: ${named} of the ${stated} the provider states`;
}

/** "Up to 150 biomarkers" inside a sentence: "up to 150 biomarkers". */
export const inSentence = (words: string): string =>
  words.charAt(0).toLowerCase() + words.slice(1);
