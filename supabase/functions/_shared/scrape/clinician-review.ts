// What a provider's own words say about a clinician reviewing the results.
// Every sync reads it here, so "reviewed" means the same for each provider.
//
// Three answers. True: the text says a doctor, GP or clinician reviews or
// reports on the results. False: the text says there is no such review. Null:
// the text says neither, which is "not stated". Nothing is inferred from who
// the provider is. Until 31/12/2026 the column defaulted to true, so 928 tests
// claimed a review no page stated.
//
// Pure: no Deno or network APIs.

const CLINICIAN = String.raw`(?:doctor|GP|clinician|oncologist)`;
/** "GP report", "doctor's review", "doctors analysis". */
const REVIEW_NOUN = String.raw`(?:GP|doctor['’]?s?|clinician['’]?s?)\s+(?:report|review|analysis)`;

const STATED: readonly RegExp[] = [
  new RegExp(String.raw`\b${REVIEW_NOUN}\b`, "i"),
  // "reviewed by a doctor", "reviewed by a UK-registered doctor", "reviewed
  // with you by our consultant oncologist". Never "your GP", who is not the
  // provider's.
  new RegExp(
    String.raw`\breviewed (?:with you )?by (?:a|an|our|the)\s+(?:[\w-]+\s+){0,2}${CLINICIAN}s?\b`,
    "i",
  ),
  new RegExp(String.raw`\b${CLINICIAN}-reviewed\b`, "i"),
  new RegExp(
    String.raw`\bcomments from (?:a|an|our|your)\s+${CLINICIAN}\b`,
    "i",
  ),
  /\bclinician consultation, results review\b/i,
  /\bexplained by a (?:Goodbody )?clinician\b/i,
];

/**
 * The words that deny it must stand right before, or right after, the review.
 * One word may describe it: "does not include a separate doctor review" on Lola
 * Health's microbiome tests was read as a review until 01/01/2027.
 */
const KIND_OF_REVIEW =
  "(?:separate|additional|individual|personal|personalised|bespoke|written|full|formal|free|specific)";
const DENIED: readonly RegExp[] = [
  new RegExp(
    String.raw`\b(?:no|without|excludes?|excluding|(?:does not|doesn['’]t|do not|don['’]t|not) (?:include|come with|have)s?)\s+(?:an?\s+|any\s+|the\s+|your\s+)?(?:${KIND_OF_REVIEW}\s+)?${REVIEW_NOUN}\b`,
    "i",
  ),
  new RegExp(
    String.raw`\b${REVIEW_NOUN}\s+(?:is|are)\s+not\s+(?:included|provided|available|part\b)`,
    "i",
  ),
  new RegExp(
    String.raw`\bnot\s+reviewed (?:with you )?by (?:a|an|our|your|the)\s+(?:[\w-]+\s+){0,2}${CLINICIAN}s?\b`,
    "i",
  ),
];

/** A review sold on top of the test says nothing about what the test includes. */
const SOLD_SEPARATELY =
  /\boptional(?:ly)?\b|\badd-?on\b|\bfor (?:an? )?(?:extra|additional)\b|(?<!\bno )\b(?:extra|additional) (?:cost|fee|charge)\b|\+\s*£/i;

const sentences = (text: string): string[] =>
  text.split(/(?<=[.!?])\s+|\s+\|\s+/).filter((part) => part.trim() !== "");

/**
 * True when the text states a clinician review of the results, false when it
 * states there is none, null when it states neither or both.
 */
export function clinicianReview(
  text: string | null | undefined,
): boolean | null {
  let stated = false;
  let denied = false;
  for (const sentence of sentences(text ?? "")) {
    if (DENIED.some((pattern) => pattern.test(sentence))) denied = true;
    else if (
      STATED.some((pattern) => pattern.test(sentence)) &&
      !SOLD_SEPARATELY.test(sentence)
    )
      stated = true;
  }
  if (stated === denied) return null;
  return stated;
}
