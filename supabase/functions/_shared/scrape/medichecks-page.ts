// What a Medichecks product page says about a doctor reviewing the results. The
// store feed never says it.
//
// How a product page words it, read on two pages on 31/12/2026: a test that
// comes with a review shows the bullet "Bespoke doctor's report" in the list
// beside its price, among "Results estimated in 8 working days", "Convenient
// testing options" and "Free delivery". A test without one (Free and Total
// Testosterone) shows the other bullets and no word about a doctor's report
// anywhere. So the bullet is the statement, and its absence says nothing: such
// a test stays not stated.
//
// The same bullet can stand on the card of another product, or name an extra
// with a price. So it counts only in the first list of the page that holds one
// of the bullets beside it: a page's own list comes before any card.
//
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
/** Where the page turns to other products, or to answers that fit any test. */
const OTHER_PRODUCTS =
  /^(?:you (?:may|might) also\b|related (?:tests|products)|recently viewed|customers? also|people also|(?:frequently|often) bought|pairs? well|similar tests|other tests|more tests|recommended (?:for you|tests|products)|compare (?:our|with|this|tests|similar|other)|upgrade\b|(?:optional )?(?:extras|add-?ons)\b|frequently asked|faqs?\b)/i;
/** Customers' words. Stars beside the title can say "Reviews" too. */
const CUSTOMERS =
  /^(?:(?:customer )?reviews|what our customers say|trustpilot)\b/i;
/** The bullets that stand beside the doctor's report in the product's list. */
const BESIDE = String.raw`results estimated in \d+(?:\s*(?:-|\u2013|to)\s*\d+)? (?:working )?days?|convenient testing options|free delivery`;
const BESIDE_BULLET = new RegExp(`^(?:${BESIDE})$`, "i");
/** Struck out: the page shows it and takes it back. */
const STRUCK_OUT = /<(s|del|strike)(?=[\s>])[^>]*>[\s\S]*?<\/\1>/gi;

const DOCTOR = String.raw`(?:doctor|GP|clinician)`;
const OF_DOCTOR = String.raw`(?:doctors?['’]?s?['’]?|GPs?['’]?s?|clinicians?['’]?s?['’]?)`;
const REVIEW = String.raw`(?:comments?|reports?|reviews?|commentary)`;
/**
 * "a", "our", "one of our qualified": at most four words before the person.
 * Never "your GP", who is not the shop's.
 */
const WHO = String.raw`(?:(?!(?:your|own)\b)[\w-]+\s+){0,4}${DOCTOR}s?\b`;

/**
 * The product's own bullet, which is the whole line: "Bespoke doctor's
 * report". A line that says more than that is a sentence, and the sentence
 * rules below decide it.
 */
const BULLET = new RegExp(
  String.raw`^(?:(?:bespoke|personalised|personalized|free|your|a)\s+){0,2}${OF_DOCTOR}\s+${REVIEW}$`,
  "i",
);
/** A tick, a dot or a dash that a list puts before its words. Never a cross. */
const LIST_MARK = /^[^\p{L}\p{N}\u00d7\u2715-\u2718\u274c\u274e]+/u;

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
    String.raw`(?<!\b(?:your|own)\s)\b${DOCTOR}s?\s+(?:will\s+)?(?:reviews?|comments?\s+on)\s+(?:your|every|all|the)\s+(?:[\w-]+\s+)?(?:results?|reports?)\b`,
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
/** Sold on top, advice, or said of some other case: nothing about this test. */
const NOT_THIS_TEST =
  /\boptional(?:ly)?\b|\badd(?:-?on|ing)\b|\badd (?:an?|our|this)\b|\b(?:extra|additional)\b|£|\b(?:if|when|where|may|might|can|could|should|some|other|unless|except|have|having|get|getting|need|want|choose|upgrade|recommend|advise|suggest)\b/i;

/** What follows a bullet that is something to buy. */
const ON_TOP = /£|^\W*(?:add|optional|extra|not included|available)\b/i;

/**
 * One line, or the bullets in it when it is nothing but bullets we know: a list
 * whose markup does not break the line comes out as one.
 */
function bulletsOf(line: string): string[] {
  const parts = line
    .replace(new RegExp(String.raw`\b(?:${BESIDE})\b`, "gi"), "\n$&\n")
    .split("\n")
    .map((part) => part.trim().replace(LIST_MARK, ""))
    .filter(Boolean);
  return parts.every((part) => BESIDE_BULLET.test(part) || BULLET.test(part))
    ? parts
    : [line];
}

/**
 * Whether the product's own list holds the bullet. The list is the first run of
 * lines that are all bullets we know, at least one of the others among them.
 */
function inOwnList(lines: readonly string[]): boolean {
  let beside = false;
  let report = false;
  let last = "";
  for (const part of [...lines.flatMap(bulletsOf), ""]) {
    if (BESIDE_BULLET.test(part)) beside = true;
    else if (BULLET.test(part)) report = true;
    else {
      if (beside) return report && !(BULLET.test(last) && ON_TOP.test(part));
      report = false;
    }
    last = part;
  }
  return false;
}

/**
 * True when the page says a doctor reviews the results, false when it says none
 * does, null when it says neither, or both. Undefined when the page has no main
 * content we know: it is then not read.
 */
export function medichecksPageReview(html: string): boolean | null | undefined {
  const main = MAIN.exec(html)?.[1];
  if (main === undefined) return undefined;
  const all = htmlToText(main.replace(STRUCK_OUT, " "), {
    preserveNewlines: true,
  })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const end = all.findIndex((line, at) => at > 0 && OTHER_PRODUCTS.test(line));
  const own = end < 0 ? all : all.slice(0, end);
  let stated = inOwnList(own);
  let denied = false;
  for (const [at, text] of own.entries()) {
    if (at > 0 && CUSTOMERS.test(text)) break;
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
