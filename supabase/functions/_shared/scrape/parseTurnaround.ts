/**
 * Parse a free-text turnaround string from a provider page into structured units.
 *
 * Provider-verified data ONLY: if the text is empty or unparseable we return
 * `unit: 'not_stated'` — never fabricate a value.
 *
 * Handles common UK diagnostic phrasings:
 *  - "next working day", "same day", "same-day"
 *  - "results in 3 hours", "24 hours", "24-48 hours"
 *  - "2-5 days", "2 to 5 working days", "up to 10 working days"
 *  - "within 2 days", "typically 3 days"
 */

export interface TurnaroundParseResult {
  raw: string | null;
  hours: number | null;
  days: number | null;
  unit: "hours" | "days" | "not_stated";
}

const HOUR_WORDS = /\b(hours?|hrs?)\b/i;
const DAY_WORDS = /(day|business day|working day)/i;

function normaliseDashes(s: string): string {
  return s.replace(/[\u2010-\u2015\u2212]/g, "-");
}

export function parseTurnaround(
  input: string | null | undefined,
): TurnaroundParseResult {
  const raw = (input ?? "").toString().trim();
  if (!raw) {
    return { raw: null, hours: null, days: null, unit: "not_stated" };
  }

  const text = normaliseDashes(raw.toLowerCase());

  // Same day / next day fast paths
  if (/\b(same[\s-]?day)\b/.test(text)) {
    return { raw, hours: 24, days: 1, unit: "hours" };
  }
  if (/\bnext\s+(working\s+)?day\b/.test(text)) {
    return { raw, hours: 24, days: 1, unit: "days" };
  }

  // Numeric range: "2-5 days", "24-48 hours", "2 to 5 working days"
  const rangeMatch = text.match(/(\d+)\s*(?:-|to)\s*(\d+)\s*([a-z ]+)/i);
  if (rangeMatch) {
    // The later end of a range: a result promised in "2-5 days" may take 5.
    const hi = parseInt(rangeMatch[2], 10);
    const tail = rangeMatch[3];
    if (HOUR_WORDS.test(tail)) {
      return {
        raw,
        hours: hi,
        days: Math.max(1, Math.ceil(hi / 24)),
        unit: "hours",
      };
    }
    if (DAY_WORDS.test(tail)) {
      return { raw, hours: hi * 24, days: hi, unit: "days" };
    }
    if (/(week|wk)/i.test(tail)) {
      return { raw, hours: hi * 24 * 7, days: hi * 7, unit: "days" };
    }
  }

  // Single number: "3 hours", "up to 10 working days", "within 2 days"
  const singleMatch = text.match(/(\d+)\s*([a-z ]+)/i);
  if (singleMatch) {
    const n = parseInt(singleMatch[1], 10);
    const tail = singleMatch[2];
    if (HOUR_WORDS.test(tail)) {
      return {
        raw,
        hours: n,
        days: Math.max(1, Math.ceil(n / 24)),
        unit: "hours",
      };
    }
    if (DAY_WORDS.test(tail)) {
      return { raw, hours: n * 24, days: n, unit: "days" };
    }
    if (/(week|wk)/i.test(tail)) {
      return { raw, hours: n * 24 * 7, days: n * 7, unit: "days" };
    }
  }

  return { raw, hours: null, days: null, unit: "not_stated" };
}

export interface TurnaroundColumns {
  turnaround_raw: string;
  turnaround_days: number | null;
  turnaround_hours: number | null;
  turnaround_unit: "hours" | "days";
}

/**
 * The four turnaround columns from one parseTurnaround() result, or null when
 * the text does not resolve to hours or days (e.g. a sentence fragment such as
 * "results, but do not provide consultations"). Callers write all four
 * together so the unit never sits at "not_stated" beside a real duration.
 */
export function turnaroundColumns(
  input: string | null | undefined,
): TurnaroundColumns | null {
  const r = parseTurnaround(input);
  if (
    r.unit === "not_stated" ||
    !r.raw ||
    (r.days === null && r.hours === null)
  ) {
    return null;
  }
  return {
    turnaround_raw: r.raw,
    turnaround_days: r.days,
    turnaround_hours: r.hours,
    turnaround_unit: r.unit,
  };
}

/** Every column that holds a result time. */
export interface ResultTimeColumns {
  turnaround_days_text: string | null;
  turnaround_raw: string | null;
  turnaround_days: number | null;
  turnaround_hours: number | null;
  turnaround_unit: "hours" | "days" | "not_stated";
  turnaround_not_stated: boolean;
}

/**
 * The columns for what a page that was read says about its result time. A page
 * that states none empties them, so a time from an older run, or one we once
 * assumed, never stays. A page that could not be read must not call this.
 */
export function resultTimeColumns(stated: string | null): ResultTimeColumns {
  const time = stated ? turnaroundColumns(stated) : null;
  return time
    ? { turnaround_days_text: stated, ...time, turnaround_not_stated: false }
    : {
        turnaround_days_text: null,
        turnaround_raw: null,
        turnaround_days: null,
        turnaround_hours: null,
        turnaround_unit: "not_stated",
        turnaround_not_stated: true,
      };
}
