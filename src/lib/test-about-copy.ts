import { countLabel } from "@/lib/count-label";
import { measurementNoun } from "@/lib/count-wording";
import { isPanelEntry } from "@/lib/resolve-test-fields";

/**
 * Platform-written "About this test" sentence. Never replaces or edits the
 * provider's own description.
 *
 * - 1 to 3 biomarkers: states plainly what the test measures.
 * - 4 or more biomarkers: no sentence. The list of biomarkers and the
 *   provider's own description follow on the page. Until 31/12/2026 a
 *   sentence typed for each provider went here ("is a blood test panel, with
 *   results in an online portal"), also on tests that are not blood tests.
 * - No biomarker list: no fallback paragraph, so nothing contradicts the page.
 */
const MAX_NAMED = 3;

const joinNames = (names: readonly string[]): string => {
  if (names.length <= 1) return names[0] ?? "";
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
};

export const buildTestAboutCopy = ({
  measurementType,
  testName,
  providerName,
  biomarkers,
  biomarkerCount,
}: {
  testName: string;
  providerName: string;
  biomarkers: readonly string[] | null | undefined;
  biomarkerCount?: number | null;
  /** What the names are: biomarkers, conditions, allergens or cancer types. */
  measurementType?: string | null;
}): string | null => {
  const names = (biomarkers ?? [])
    .map((b) => (typeof b === "string" ? b.trim() : ""))
    .filter((b) => b.length > 0);
  // A number above the names, or a panel nobody has itemised, makes "measures
  // 2 biomarkers" untrue.
  if (
    names.length === 0 ||
    names.length > MAX_NAMED ||
    (biomarkerCount ?? 0) > names.length ||
    names.some(isPanelEntry)
  )
    return null;
  const noun = measurementNoun(measurementType);
  const verb = noun.plural === "biomarkers" ? "measures" : "tests for";
  return `The ${testName} from ${providerName} ${verb} ${countLabel(names.length, noun.singular, noun.plural)}: ${joinNames(names)}.`;
};
