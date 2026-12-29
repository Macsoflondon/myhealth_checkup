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
