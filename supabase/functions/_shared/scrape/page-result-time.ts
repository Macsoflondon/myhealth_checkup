// The result time a product page states, for a shop whose theme prints it
// outside the product text, so the feed does not carry it: London Health
// Company and Clinilabs.
//
// No page could be saved when this was written (31/12/2026). It reads the
// page's plain text. The check of that day recorded "1–2 working days" at
// London Health Company, and "same day, sample by 4pm" and "5 days" at
// Clinilabs. The first live run of each shop confirms the shape
// (scrape_runs.metadata.result_time_pages).
import { htmlToText } from "./html.ts";
import { statedTime, type StatedTime, timeWords } from "./result-time.ts";

/** What differs between two shops. */
interface PageRules {
  /** Every way the shop writes a time. */
  times: RegExp;
  /** What else on the page is given in the same words of time. */
  notResults: RegExp;
  /** A sentence that is never about this product's result time. */
  never: RegExp;
  /** A sentence that is, although it names no result. */
  always?: RegExp;
  /** A line beside a bare time that shows it is the product's own badge. */
  badge?: RegExp;
  words(time: Found): string;
}

interface Found {
  /** The longest it takes, to compare two times. */
  days: number;
  /** Null for "same day", which has no number. */
  time: StatedTime | null;
  within: boolean;
}

const RESULTS = /\b(?:results?|reports?|reported|turnaround)\b/gi;

/** The same words of time are used for posting the kit and for refunds. */
const POSTING =
  /\b(?:deliver(?:y|ies)|dispatch\w*|ship\w*|postage|posted|refunds?|returns)\b/gi;
/** How to prepare: "Avoid exercise for 48 hours, it can affect results." */
const PREPARATION =
  /\b(?:avoid|affects?|before|stop|fast(?:ing)?|wait|collect|don['’]t|do not)\b/i;
/** Blocks after the product that hold customers' words or other products. */
const AFTER_PRODUCT =
  /^(?:customer reviews|reviews|you may also like|related products|recently viewed)\b/i;

const DAYS: Record<StatedTime["unit"], number> = {
  hours: 1 / 24,
  days: 1,
  "working days": 1,
  "business days": 1,
  weeks: 7,
};

/** How far the nearest match of `words` is from the time, or Infinity. */
function distance(
  text: string,
  words: RegExp,
  from: number,
  to: number,
): number {
  return Math.min(
    ...[...text.matchAll(words)].map(({ 0: word, index }) =>
      index < from ? from - index - word.length : index - to,
    ),
    Infinity,
  );
}

/** The longest result time the page states about its product, or null. */
function pageTime(html: string, rules: PageRules): string | null {
  const lines = htmlToText(html, { preserveNewlines: true })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  /** True when the time at `from` in this text is about results. */
  const aboutResults = (text: string, from: number, to: number): boolean => {
    const results = distance(text, RESULTS, from, to);
    return (
      Number.isFinite(results) &&
      results < distance(text, rules.notResults, from, to)
    );
  };
  const found: Found[] = [];
  for (const [index, line] of lines.entries()) {
    if (found.length > 0 && AFTER_PRODUCT.test(line)) break;
    const above = lines[index - 1] ?? "";
    const below = lines[index + 1] ?? "";
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      for (const match of sentence.matchAll(rules.times)) {
        const sameDay = /^same/i.test(match[0]);
        const time = sameDay ? null : statedTime(match[0]);
        if (!sameDay && !time) continue;
        const end = match.index + match[0].length;
        // A line that holds little but the time belongs to its label, the
        // line above it or the one below.
        const bare = sentence.replace(match[0], "").trim().length < 12;
        const stated =
          rules.always?.test(sentence) ||
          aboutResults(sentence, match.index, end) ||
          (bare &&
            (aboutResults(
              `${above} ${sentence}`,
              above.length + 1 + match.index,
              above.length + 1 + end,
            ) ||
              aboutResults(`${sentence} ${below}`, match.index, end) ||
              rules.badge?.test(above) ||
              rules.badge?.test(below)));
        if (!stated || rules.never.test(sentence)) continue;
        found.push({
          days: time ? time.high * DAYS[time.unit] : 0,
          time,
          within: /\bwithin\b/i.test(
            sentence.slice(Math.max(0, match.index - 20), match.index),
          ),
        });
      }
    }
  }
  const latest = Math.max(...found.map(({ days }) => days));
  const chosen = found.find(({ days }) => days === latest);
  return chosen ? rules.words(chosen) : null;
}

const LONDON_HEALTH: PageRules = {
  times:
    /\d+\s*(?:(?:to|[-\u2010-\u2015])\s*\d+\s*)?(?:working days?|business days?|hours?|hrs?|weeks?)\b/gi,
  notResults: POSTING,
  never: PREPARATION,
  words({ time, within }) {
    if (!time) return "Results the same day";
    const limit = within && time.low === time.high ? "within" : "in";
    return `Results ${limit} ${timeWords(time)}`;
  },
};

/**
 * The result time the page states, or null. A page can state a general time
 * beside the product's own. When two differ the later one counts, so the site
 * never promises a result sooner than the provider does.
 */
export const londonHealthPageTime = (html: string): string | null =>
  pageTime(html, LONDON_HEALTH);

/**
 * Clinilabs draws the blood at its clinic, so a page also gives times for
 * appointments, and speaks of its tests in general.
 */
const CLINILABS: PageRules = {
  times:
    /\bsame(?:[- ]working)?[- ]day\b|\d+\s*(?:(?:to|[-\u2010-\u2015])\s*\d+\s*)?(?:working days?|business days?|days?|hours?|hrs?|weeks?)\b/gi,
  notResults: new RegExp(
    `${POSTING.source}|\\b(?:appointments?|slots?|book(?:ing|ings|ed)?|visits?|walk[- ]in|open(?:ing)?|cancel\\w*|resched\\w*)\\b`,
    "gi",
  ),
  never:
    /\b(?:avoid|affects?|fast(?:ing|ed)?|don['\u2019]t|do not|valid|expires?|repeat(?:ed)?|re-?test\w*|again|every|stop(?:ped)?|(?:some|most|many|other|certain|specialist|all) (?:of our )?(?:blood )?(?:tests|results))\b/i,
  // "Same day, sample by 4pm" names no result.
  always:
    /\bsame(?:[- ]working)?[- ]day\b.*\b(?:samples?|taken|collected|received)\b.*\bb(?:y|efore) \d|\bsamples?\b.*\bb(?:y|efore) \d.*\bsame(?:[- ]working)?[- ]day\b/i,
  // The count beside it in the row of badges, "1 Biomarker".
  badge: /^\d+\+? biomarkers?$/i,
  words: ({ time }) =>
    time
      ? timeWords(time).replace(/\b[a-z]/g, (letter) => letter.toUpperCase())
      : "Same Day",
};

/** The same for Clinilabs, in the words of its own badge ("Same Day", "5 Days"). */
export const clinilabsPageTime = (html: string): string | null =>
  pageTime(html, CLINILABS);
