// Turns a provider's own sentence about results into the wording the
// catalogue stores ("Results in 3–5 working days"). Nothing is estimated:
// text with no stated time gives null.
//
// Imports nothing, so Deno and Vitest both load it.

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  one: 1,
  two: 2,
  three: 3,
  four: 4,
  five: 5,
  six: 6,
  seven: 7,
  eight: 8,
  nine: 9,
  ten: 10,
};

const TIME =
  /(within|about|around)?\s*(?:up to\s*)?(\d+)\s*(?:(?:to|[-–])\s*(\d+)\s*)?(working days?|weeks?)\b/gi;

interface Span {
  low: number;
  high: number;
  within: boolean;
  about: boolean;
  unit: "working days" | "weeks";
}

/** Every time stated in a sentence, number words included. */
function spans(text: string): Span[] {
  const digits = text.replace(
    /\b(one|two|three|four|five|six|seven|eight|nine|ten)\b/gi,
    (word) => String(NUMBER_WORDS[word.toLowerCase()] ?? word),
  );
  return [...digits.matchAll(TIME)].map((match) => {
    const low = Number(match[2]);
    const lead = digits.slice(Math.max(0, match.index - 14), match.index);
    return {
      low,
      high: match[3] ? Number(match[3]) : low,
      within: /within/i.test(`${lead}${match[1] ?? ""}`),
      about: /about|around/i.test(match[1] ?? ""),
      unit: /week/i.test(match[4] ?? "") ? "weeks" : "working days",
    };
  });
}

function wording(low: number, high: number, span: Span): string {
  const unit = high === 1 ? span.unit.replace(/s$/, "") : span.unit;
  if (low !== high) return `Results in ${low}–${high} ${unit}`;
  const about = span.about ? "about " : "";
  return `Results ${span.within ? "within" : "in"} ${about}${high} ${unit}`;
}

/**
 * The time in a sentence that is only about results, such as Goodbody's
 * "Results:" fact. Results that come in stages give the first and the last.
 */
export function resultTimeFromFact(text: string | null): string | null {
  const found = spans(text ?? "");
  const [first] = found;
  if (!first) return null;
  const same = found.filter((span) => span.unit === first.unit);
  return wording(
    Math.min(...same.map((span) => span.low)),
    Math.max(...same.map((span) => span.high)),
    first,
  );
}

/** The first result time stated in a whole page of text, in working days. */
export function resultTimeFromPage(text: string): string | null {
  const found = spans(text).filter((span) => span.unit === "working days");
  const chosen =
    found.find((span) => span.low !== span.high) ??
    found.find((span) => span.within) ??
    found[0];
  if (chosen)
    return wording(chosen.low, chosen.high, { ...chosen, about: false });
  return /same[- ]day results/i.test(text)
    ? "Same-day results available"
    : null;
}

/** One time a provider states, in the provider's own unit. */
export interface StatedTime {
  low: number;
  high: number;
  unit: "hours" | "days" | "working days" | "business days" | "weeks";
}

/** "4 h", "5 d", "24 hours", "2-3 working days", "4 to 6 weeks". */
const STATED_TIME =
  /(\d+)\s*(?:(?:to|[-\u2010-\u2015])\s*(\d+)\s*)?(working days?|business days?|hours?|hrs?|h|days?|d|weeks?|wks?)\b/i;

const statedUnit = (written: string): StatedTime["unit"] => {
  const unit = written.toLowerCase();
  if (unit.startsWith("working")) return "working days";
  if (unit.startsWith("business")) return "business days";
  if (unit.startsWith("h")) return "hours";
  return unit.startsWith("w") ? "weeks" : "days";
};

/** The first time in a text about results, or null. Nothing is converted. */
export function statedTime(text: string | null | undefined): StatedTime | null {
  const match = STATED_TIME.exec(text ?? "");
  const low = Number(match?.[1]);
  const high = Number(match?.[2] ?? match?.[1]);
  if (!match || !(low > 0) || high < low) return null;
  return { low, high, unit: statedUnit(match[3] ?? "") };
}

/** "5 days", "1 working day", "2\u20133 working days". */
export function timeWords({ low, high, unit }: StatedTime): string {
  const words = high === 1 ? unit.replace(/s$/, "") : unit;
  return low === high ? `${high} ${words}` : `${low}\u2013${high} ${words}`;
}
