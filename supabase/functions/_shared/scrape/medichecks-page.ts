// What a Medichecks product page says about a doctor reviewing the results. The
// store feed never says it.
//
// How a product page words it, read on two pages on 31/12/2026: a test that
// comes with a review shows the bullet "Bespoke doctor's report" in the list
// beside its price, between bullets such as "Convenient testing options" and
// "Free delivery". A test without one (Free and Total Testosterone) shows the
// other bullets and no word about a doctor's report anywhere. So the bullet is
// the statement, and its absence says nothing: such a test stays not stated.
// No page's markup could be saved, so the shell comes from another page of the
// same shop: the page's own content sits in <main id="MainContent">, and every
// page of the shop, whatever it sells, describes the company as "UK private
// blood tests and at-home health checks, with results reviewed by doctors".
// That line says nothing about one test, so only the main content counts. The
// first live runs confirm the reading (scrape_runs.metadata.review_pages).
//
// Imports nothing from Deno, npm or esm.sh.
import { htmlToText } from "./html.ts";

const MAIN = /<main\b[^>]*\bid=["']MainContent["'][^>]*>([\s\S]*?)<\/main>/i;
/** Blocks after the product: customers' words, other products. */
const AFTER_PRODUCT =
  /^(?:(?:customer )?reviews|what our customers say|trustpilot|you may also like|related (?:tests|products)|recently viewed|customers also)\b/i;

const DOCTOR = String.raw`(?:doctor|GP|clinician)`;
const OF_DOCTOR = String.raw`(?:doctors?['’]?s?['’]?|GPs?['’]?s?|clinicians?['’]?s?['’]?)`;
const REVIEW = String.raw`(?:comments?|reports?|reviews?|commentary)`;
/** "a", "our", "one of our qualified": at most four words before the person. */
const WHO = String.raw`(?:[\w-]+\s+){0,4}${DOCTOR}s?\b`;

/**
 * The product's own bullet, which is the whole line: "Bespoke doctor's
 * report". A line that says more than that is a sentence, and the sentence
 * rules below decide it.
 */
const BULLET = new RegExp(
  String.raw`^(?:(?:bespoke|personalised|personalized|free|your|a)\s+){0,2}${OF_DOCTOR}\s+${REVIEW}$`,
  "i",
);
/** A tick, a dot or a dash that a list puts before its words. */
const LIST_MARK = /^[^\p{L}\p{N}]+/u;

const STATED: readonly RegExp[] = [
  // "Doctor's comments are included", "GP report included".
  new RegExp(
    String.raw`\b${OF_DOCTOR}\s+${REVIEW}\s+(?:(?:is|are)\s+)?included\b`,
    "i",
  ),
  // "Includes a doctor's report", "including doctor's comments".
  new RegExp(
    String.raw`\binclud(?:es?|ing)\s+(?:(?:an?|our|your|the|free)\s+){0,2}${OF_DOCTOR}\s+${REVIEW}\b`,
    "i",
  ),
  // "Your results are reviewed by a doctor", "each report is reviewed by one of our GPs".
  new RegExp(
    String.raw`\b(?:results?|reports?)\b[^.!?]{0,60}\breviewed\s+by\s+${WHO}`,
    "i",
  ),
  // "Our doctors review your results", "a doctor will comment on your results".
  new RegExp(
    String.raw`\b${DOCTOR}s?\s+(?:will\s+)?(?:reviews?|comments?\s+on)\s+(?:your|every|all|the)\s+(?:[\w-]+\s+)?(?:results?|reports?)\b`,
    "i",
  ),
  new RegExp(
    String.raw`\b${DOCTOR}[- ]reviewed\s+(?:results?|reports?)\b`,
    "i",
  ),
];
/** The denial has to stand beside the review itself. */
const DENIED: readonly RegExp[] = [
  new RegExp(
    String.raw`\b(?:no|without|excludes?|excluding|(?:does|do|is|are)(?:\s+not|n['’]t)\s+(?:include|come\s+with|have))\s+(?:(?:an?|any|the|your)\s+)?${OF_DOCTOR}\s+${REVIEW}\b`,
    "i",
  ),
  new RegExp(
    String.raw`\b${OF_DOCTOR}\s+${REVIEW}\s+(?:(?:is|are)\s+)?not\s+(?:included|provided|available)\b`,
    "i",
  ),
  new RegExp(
    String.raw`\b(?:not|never)\s+(?:be\s+)?reviewed\s+by\s+${WHO}`,
    "i",
  ),
];
/** Sold on top, or said of some other case: nothing about this test. */
const NOT_THIS_TEST =
  /\boptional(?:ly)?\b|\badd-?on\b|\bfor (?:an? )?(?:extra|additional)\b|\+\s*£|\b(?:if|may|might|could|should|some|other|unless|except)\b/i;

/**
 * True when the page says a doctor reviews the results, false when it says none
 * does, null when it says neither, or both. Undefined when the page has no main
 * content we know: it is then not read.
 */
export function medichecksPageReview(html: string): boolean | null | undefined {
  const main = MAIN.exec(html)?.[1];
  if (main === undefined) return undefined;
  let stated = false;
  let denied = false;
  let started = false;
  for (const line of htmlToText(main, { preserveNewlines: true }).split("\n")) {
    const text = line.trim();
    if (!text) continue;
    if (started && AFTER_PRODUCT.test(text)) break;
    started = true;
    if (BULLET.test(text.replace(LIST_MARK, ""))) {
      stated = true;
      continue;
    }
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (sentence.endsWith("?")) continue;
      if (DENIED.some((pattern) => pattern.test(sentence))) denied = true;
      else if (
        !NOT_THIS_TEST.test(sentence) &&
        STATED.some((pattern) => pattern.test(sentence))
      )
        stated = true;
    }
  }
  return stated === denied ? null : stated;
}
