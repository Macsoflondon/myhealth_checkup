// Trustpilot's public Business Units API: which business we ask about, and how
// an answer is read. Pure, no Deno or network imports.
// https://developers.trustpilot.com/business-units-api-(public)/

/** Each provider's own web address, the name Trustpilot lists a business by. */
export const PROVIDER_DOMAINS: Readonly<Record<string, string>> = {
  medichecks: "www.medichecks.com",
  "medical-diagnosis": "www.medical-diagnosis.co.uk",
  "lola-health": "lolahealth.com",
  "london-medical-laboratory": "londonmedicallaboratory.com",
  "london-health-company": "londonhealthcompany.co.uk",
  "goodbody-clinic": "goodbodyclinic.com",
  clinilabs: "clinilabs.co.uk",
  randox: "randoxhealth.com",
  "sports-blood-tests": "www.sportsbloodtests.co.uk",
};

export const businessUnitUrl = (domain: string): string =>
  `https://api.trustpilot.com/v1/business-units/find?name=${encodeURIComponent(domain)}`;

export type Reading =
  | { state: "rated"; rating: number; count: number; sourceUrl: string }
  /** Listed, with no published score or no review yet. */
  | { state: "unrated" }
  | { state: "unreadable"; reason: string };

const record = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
const bare = (domain: string): string =>
  domain.toLowerCase().replace(/^www\./, "");

/** Reads one business unit. A score is taken only for the business asked for. */
export function readBusinessUnit(body: unknown, domain: string): Reading {
  const unit = record(body);
  const listedAs = record(unit["name"])["identifying"];
  if (typeof listedAs !== "string" || bare(listedAs) !== bare(domain))
    return {
      state: "unreadable",
      reason: "the answer was about another business",
    };
  const rating = record(unit["score"])["trustScore"];
  const count = record(unit["numberOfReviews"])["total"];
  if (typeof rating !== "number" || typeof count !== "number")
    return { state: "unreadable", reason: "the answer held no score" };
  if (count === 0 || rating === 0) return { state: "unrated" };
  if (rating < 1 || rating > 5 || count < 0 || !Number.isInteger(count))
    return { state: "unreadable", reason: "the score was out of range" };
  return {
    state: "rated",
    rating,
    count,
    sourceUrl: `https://uk.trustpilot.com/review/${listedAs}`,
  };
}
