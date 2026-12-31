/**
 * Builds a factual, human-readable summary for a test listing when the
 * provider has not published its own description.
 *
 * Every clause is derived from data we hold for that listing (measurement
 * count, sample method, turnaround, provider name) — nothing is invented, so
 * the copy stays compliant and useful for both visitors and crawlers.
 */
import { describeSampleType } from "@/lib/sampleType";

export interface TestSummaryInput {
  readonly testName: string;
  readonly providerName?: string | null;
  readonly measurementCount?: number | null;
  /** biomarkers | cancers | allergens | conditions */
  readonly measurementType?: string | null;
  /** The provider's own words for its count, such as "Up to 150 biomarkers". */
  readonly measurementLabel?: string | null;
  readonly sampleType?: string | null;
  readonly collectionMethod?: string | null;
  readonly turnaroundText?: string | null;
  readonly category?: string | null;
  readonly homeKitAvailable?: boolean | null;
  readonly clinicVisitAvailable?: boolean | null;
}

const MEASUREMENT_LABELS: Record<string, [string, string]> = {
  biomarkers: ["biomarker", "biomarkers"],
  cancers: ["cancer signal", "cancer signals"],
  allergens: ["allergen", "allergens"],
  conditions: ["condition", "conditions"],
};

const measurementLabel = (count: number, type?: string | null): string => {
  const key = (type ?? "biomarkers").toLowerCase();
  const pair = MEASUREMENT_LABELS[key] ?? MEASUREMENT_LABELS["biomarkers"]!;
  return count === 1 ? pair[0] : pair[1];
};

const tidy = (value?: string | null): string =>
  (value ?? "").trim().replace(/\s+/g, " ");

/** Lower-case the first letter unless the word is a brand such as "QuickDraw". */
const softLower = (value: string): string =>
  /^[A-Z][a-z]+[A-Z]/.test(value)
    ? value
    : value.charAt(0).toLowerCase() + value.slice(1);

const describeCollection = (raw: string): string => {
  if (!raw) return "";
  if (/sample|swab|kit|visit|draw|appointment/i.test(raw))
    return softLower(raw);
  const info = describeSampleType(raw);
  if (info.token === "finger_prick") return "a finger-prick blood sample";
  if (/^finger-prick or venous$/i.test(info.label ?? ""))
    return "a finger-prick or venous blood sample";
  if (info.token === "multiple") return softLower(info.label ?? raw);
  if (info.token && info.label) {
    const label = softLower(info.label);
    return /sample|clipping|device|draw|\)$/i.test(label)
      ? `a ${label}`
      : `a ${label} sample`;
  }
  return `a ${softLower(raw)} sample`;
};

const lowerFirst = (value: string): string =>
  value.length > 1 && value.slice(1) === value.slice(1).toLowerCase()
    ? value.charAt(0).toLowerCase() + value.slice(1)
    : value;

/**
 * Returns a summary sentence for a listing, or an empty string when we hold
 * too little data to say anything substantive.
 */
export const buildTestSummary = (input: TestSummaryInput): string => {
  const name = tidy(input.testName);
  if (!name) return "";

  const provider = tidy(input.providerName);
  const sentences: string[] = [];

  const count = input.measurementCount ?? null;
  const category = tidy(input.category);

  const opening = provider
    ? `${name} is a private ${category ? `${lowerFirst(category)} ` : ""}test from ${provider}`
    : `${name} is a private ${category ? `${lowerFirst(category)} ` : ""}test`;

  const covered =
    lowerFirst(tidy(input.measurementLabel)) ||
    (count && count > 0
      ? `${count} ${measurementLabel(count, input.measurementType)}`
      : "");
  sentences.push(covered ? `${opening}, covering ${covered}.` : `${opening}.`);

  const rawCollection = tidy(input.collectionMethod) || tidy(input.sampleType);
  // Feeds store bare tokens ("venous", "finger-prick"), which read badly in a
  // sentence — expand them via the shared sample helper. "blood sample" is
  // only ever added to genuine blood samples.
  const collection = describeCollection(rawCollection);
  const collectionOptions: string[] = [];
  if (input.homeKitAvailable) collectionOptions.push("an at-home kit");
  if (input.clinicVisitAvailable)
    collectionOptions.push("a clinic appointment");

  if (collection) {
    sentences.push(
      collectionOptions.length > 0
        ? `Sample collection is by ${collection}, available via ${collectionOptions.join(" or ")}.`
        : `Sample collection is by ${collection}.`,
    );
  } else if (collectionOptions.length > 0) {
    sentences.push(`Available via ${collectionOptions.join(" or ")}.`);
  }

  const turnaround = tidy(input.turnaroundText)
    // Provider feeds prefix their own wording ("Results typically within 2
    // days"), which would otherwise duplicate the sentence stem below.
    .replace(/^results?\b[:,-]?\s*/i, "")
    .replace(/^(are\s+)?(typically|usually|generally|normally)\s+/i, "")
    .replace(/^(returned|available|delivered|back)\s+/i, "")
    .replace(/^(in|within)\s+/i, "")
    .replace(/\s+results?$/i, "");
  if (turnaround && (/\d/.test(turnaround) || /next day/i.test(turnaround))) {
    sentences.push(
      /^next day/i.test(turnaround)
        ? "Results are typically returned the next day."
        : `Results are typically returned in ${lowerFirst(turnaround)}.`,
    );
  }

  // A lone opening sentence with no count or logistics adds nothing beyond the
  // card title, so treat it as no summary at all.
  if (sentences.length === 1 && !covered) return "";

  return sentences.join(" ");
};

/**
 * Summary for display: the provider's own description when present, otherwise
 * a generated factual summary, otherwise an empty string.
 */

/**
 * Provider-level boilerplate that some feeds repeat verbatim across dozens of
 * listings. It says nothing about the individual test, so we generate a
 * factual summary from the listing's own data instead.
 */
const GENERIC_DESCRIPTION_PATTERNS: readonly RegExp[] = [
  /^lola health offers home blood testing/i,
  /^price includes the premium report\.?$/i,
];

const isGenericDescription = (description?: string | null): boolean => {
  const value = tidy(description);
  if (!value) return true;
  return GENERIC_DESCRIPTION_PATTERNS.some((re) => re.test(value));
};

export const resolveTestSummary = (
  description: string | null | undefined,
  input: TestSummaryInput,
): string => {
  const provided = tidy(description);
  if (provided && !isGenericDescription(provided)) return provided;
  return buildTestSummary(input) || provided;
};

/**
 * Short excerpt of a provider description for space-constrained surfaces such
 * as test cards. The text is never paraphrased or rewritten — we return the
 * provider's own words verbatim, cut at the first sentence boundary that fits
 * (or a word boundary with an ellipsis when no sentence fits). Falls back to
 * the factual generated summary when there is no usable provider text.
 */
const CARD_SUMMARY_MAX_LENGTH = 200;

export const excerptTestDescription = (
  description: string | null | undefined,
  input: TestSummaryInput,
  maxLength: number = CARD_SUMMARY_MAX_LENGTH,
): string => {
  const full = resolveTestSummary(description, input);
  if (!full || full.length <= maxLength) return full;

  // Prefer cutting at the end of an early sentence (verbatim excerpt).
  const window = full.slice(0, maxLength + 1);
  const sentenceEnd = Math.max(
    window.lastIndexOf(". "),
    window.lastIndexOf("! "),
    window.lastIndexOf("? "),
  );
  // Require at least a third of the budget so we don't emit a fragment.
  if (sentenceEnd >= Math.floor(maxLength / 3)) {
    return full.slice(0, sentenceEnd + 1);
  }

  const wordEnd = window.lastIndexOf(" ");
  return `${full.slice(0, wordEnd > 0 ? wordEnd : maxLength).trimEnd()}…`;
};

/**
 * The words for a card's description, and whose they are. Null when the
 * provider's description has not been read yet (undefined), so a server page
 * does not show one text and the loaded page another. `fromListing` is true
 * for a sentence built from the listing's own data: a page labels it, because
 * the space is for the provider's words.
 */
export const cardDescription = (
  description: string | null | undefined,
  input: TestSummaryInput,
): { text: string; fromListing: boolean } | null => {
  if (description === undefined) return null;
  const text = excerptTestDescription(description, input);
  if (!text) return null;
  return { text, fromListing: isGenericDescription(description) };
};
