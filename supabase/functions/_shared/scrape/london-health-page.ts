// The result time a London Health Company product page states. The shop's
// theme prints it outside the product text, so the feed does not carry it.
//
// No page could be saved when this was written (31/12/2026). It reads the
// page's plain text, and the sentence the check of that day recorded was
// "1–2 working days".
import { htmlToText } from "./html.ts";
import { statedTime, type StatedTime, timeWords } from "./result-time.ts";

const RESULTS = /\b(?:results?|reports?|reported|turnaround)\b/gi;
/** The same words of time are used for posting the kit and for refunds. */
const POSTING =
  /\b(?:deliver(?:y|ies)|dispatch\w*|ship\w*|postage|posted|refunds?|returns)\b/gi;
/** How to prepare: "Avoid exercise for 48 hours, it can affect results." */
const PREPARATION =
  /\b(?:avoid|affects?|before|stop|fast(?:ing)?|wait|collect|don['’]t|do not)\b/i;
const TIMES =
  /\d+\s*(?:(?:to|[-\u2010-\u2015])\s*\d+\s*)?(?:working days?|business days?|hours?|hrs?|weeks?)\b/gi;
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

/** True when the time at `from` in this text is about results. */
function aboutResults(text: string, from: number, to: number): boolean {
  const results = distance(text, RESULTS, from, to);
  return (
    Number.isFinite(results) && results < distance(text, POSTING, from, to)
  );
}

interface Found extends StatedTime {
  within: boolean;
}

/**
 * The result time the page states, or null. A page can state a general time
 * beside the product's own. When two differ the later one counts, so the site
 * never promises a result sooner than the provider does.
 */
export function londonHealthPageTime(html: string): string | null {
  const lines = htmlToText(html, { preserveNewlines: true })
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);
  const found: Found[] = [];
  for (const [index, line] of lines.entries()) {
    if (found.length > 0 && AFTER_PRODUCT.test(line)) break;
    for (const sentence of line.split(/(?<=[.!?])\s+/)) {
      for (const match of sentence.matchAll(TIMES)) {
        const time = statedTime(match[0]);
        if (!time) continue;
        const end = match.index + match[0].length;
        // A line that holds little but the time belongs to its label, the
        // line above it or the one below.
        const bare = sentence.replace(match[0], "").trim().length < 12;
        const above = `${lines[index - 1] ?? ""} `;
        const stated =
          aboutResults(sentence, match.index, end) ||
          (bare &&
            (aboutResults(
              above + sentence,
              above.length + match.index,
              above.length + end,
            ) ||
              aboutResults(
                `${sentence} ${lines[index + 1] ?? ""}`,
                match.index,
                end,
              )));
        if (!stated || PREPARATION.test(sentence)) continue;
        found.push({
          ...time,
          within: /\bwithin\b/i.test(
            sentence.slice(Math.max(0, match.index - 20), match.index),
          ),
        });
      }
    }
  }
  const days = (time: StatedTime) => time.high * DAYS[time.unit];
  const latest = Math.max(...found.map(days));
  const chosen = found.find((time) => days(time) === latest);
  if (!chosen) return null;
  const limit = chosen.within && chosen.low === chosen.high ? "within" : "in";
  return `Results ${limit} ${timeWords(chosen)}`;
}
