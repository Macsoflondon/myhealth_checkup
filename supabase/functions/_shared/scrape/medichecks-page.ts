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
// The list items of twelve product pages, read on 21/07/2026 and kept in
// provider_test_history, say the same: ten hold the bullet beside "Convenient
// testing options" and "Results in 4 working days (estimated)", and two hold
// the others without it. They are a test in medichecks-page.test.ts.
//
// The same bullet can stand on the card of another product, or name an extra
// with a price. So it counts only in the first list of the page that holds one
// of the bullets beside it, and only above the first link to another product:
// a card links to what it sells.
//
// A sentence never says that a review is included. Until 01/01/2027 five forms
// of words did, all of them guesses. They took "Results are reviewed by a doctor
// for a small fee", a customer's "My results were reviewed by a doctor" and the
// shop's own line about the company for a statement about the test.
//
// Nor does a sentence, or any bullet, say that none is included. No page was
// ever seen to say so, and "Our basic test does not include a doctor's report"
// or "Results you upload are not reviewed by our doctors" speak of something
// else. A denial only takes the bullet's word back: the test is then not stated.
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
const PRODUCT_LINK = /<a\b[^>]*\bhref=["'][^"']*\/products\/([^"'/?#]+)/gi;
const CANONICAL =
  /<link\b[^>]*\brel=["']canonical["'][^>]*\bhref=["'][^"']*\/products\/([^"'/?#]+)/i;
/** The bullets that stand beside the doctor's report in the product's list. */
const BESIDE = String.raw`results (?:estimated )?in \d+(?:\s*(?:-|\u2013|to)\s*\d+)? (?:working )?days?(?: \(estimated\))?|convenient testing options|free delivery`;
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
 * report". A line that says more than that is a sentence, and no sentence says
 * that a review is included.
 */
const BULLET = new RegExp(
  String.raw`^(?:(?:bespoke|personalised|personalized|free|your|a)\s+){0,2}${OF_DOCTOR}\s+${REVIEW}$`,
  "i",
);
/** A tick, a dot or a dash that a list puts before its words. Never a cross. */
const LIST_MARK = /^[^\p{L}\p{N}\u00d7\u2715-\u2718\u274c\u274e]+/u;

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
/** What follows a bullet that is something to buy. */
const ON_TOP = /£|^\W*(?:add|optional|extra|not included|available)\b/i;

/**
 * One line, or the bullets in it when it is nothing but bullets we know: a list
 * whose markup does not break the line comes out as one.
 */
function bulletsOf(line: string): string[] {
  const parts = line
    .replace(new RegExp(String.raw`\b(?:${BESIDE})(?!\w)`, "gi"), "\n$&\n")
    .split("\n")
    .map((part) => part.trim().replace(LIST_MARK, ""))
    .filter(Boolean);
  return parts.every((part) => BESIDE_BULLET.test(part) || BULLET.test(part))
    ? parts
    : [line];
}

/** How a run of bullets notes the doctor's report. No page line reads so. */
const REPORT = "\u0000";

/**
 * Whether the product's own list holds the bullet. The list is the first run of
 * lines that are all bullets we know, at least one of the others among them. A
 * bullet that comes a second time starts another list.
 */
function inOwnList(lines: readonly string[]): boolean {
  let run: string[] = [];
  for (const part of [...lines.flatMap(bulletsOf), ""]) {
    const report = BULLET.test(part);
    const key = report ? REPORT : part.toLowerCase();
    const known = report || BESIDE_BULLET.test(part);
    if (known && !run.includes(key)) {
      run.push(key);
      continue;
    }
    if (run.some((bullet) => bullet !== REPORT))
      return (
        run.includes(REPORT) && !(run.at(-1) === REPORT && ON_TOP.test(part))
      );
    run = known ? [key] : [];
  }
  return false;
}

/** The part of the main content above the first link to another product. */
function aboveOtherProducts(main: string, own: string | undefined): string {
  const title = Math.max(0, main.search(/<h1\b/i));
  for (const link of main.matchAll(PRODUCT_LINK))
    if (link.index > title && link[1]?.toLowerCase() !== own?.toLowerCase())
      return main.slice(0, link.index);
  return main;
}

/**
 * True when the product's own list holds the doctor's report and no line above
 * other products takes it back. Null when the page does not state one: never
 * false, because no page says so of its own test in words we know. Undefined when the page has no main content we know: it is then not read.
 */
export function medichecksPageReview(html: string): true | null | undefined {
  const main = MAIN.exec(html)?.[1];
  if (main === undefined) return undefined;
  const all = htmlToText(
    aboveOtherProducts(main, CANONICAL.exec(html)?.[1]).replace(
      STRUCK_OUT,
      " ",
    ),
    {
      preserveNewlines: true,
    },
  )
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const end = all.findIndex((line, at) => at > 0 && OTHER_PRODUCTS.test(line));
  const own = end < 0 ? all : all.slice(0, end);
  const stated = inOwnList(own);
  let denied = false;
  for (const [at, text] of own.entries()) {
    if (at > 0 && CUSTOMERS.test(text)) break;
    for (const sentence of text.split(/(?<=[.!?])\s+/)) {
      if (sentence.endsWith("?")) continue;
      if (DENIED.some((pattern) => pattern.test(sentence))) denied = true;
    }
  }
  return stated && !denied ? true : null;
}
