// Which page of its own website each provider states its overall review score
// on, which platform it names there, and how that one statement is read. Pure:
// no network, no Deno.
//
// A score is taken only when the platform and the number stand together in the
// configured pattern. Nothing is estimated, and star pictures, single reviews
// and product ratings are never read.
//
// Checked on 02/01/2027. No entry for medical-diagnosis,
// london-medical-laboratory, london-health-company, randox or
// sports-blood-tests: none of their homepages shows an overall score with the
// platform it comes from.
import { decodeEntities, htmlToText } from "../_shared/scrape/html.ts";

export type Platform = "trustpilot" | "feefo" | "google";

interface RatingPage {
  url: string;
  platform: Platform;
  /** "text": what a visitor reads. "markup": the platform is named by a link. */
  read: "text" | "markup";
  /** Group "score", and group "count" where the provider states a number. */
  pattern: RegExp;
}

export const PROVIDER_PAGES: Readonly<Record<string, RatingPage>> = {
  // Its link to Trustpilot reads "Rated Excellent · 4.5 out of 5".
  "lola-health": {
    url: "https://lolahealth.com/",
    platform: "trustpilot",
    read: "markup",
    pattern:
      /<a\b[^>]*\bhref="https:\/\/uk\.trustpilot\.com\/review\/lolahealth\.com?"[^>]*>\s*Rated [A-Z][a-z]+ · (?<score>\d(?:\.\d)?) out of 5\s*<\/a>/g,
  },
  // "Excellent 4.8 Trustpilot"
  "goodbody-clinic": {
    url: "https://goodbodyclinic.com/",
    platform: "trustpilot",
    read: "text",
    pattern:
      /\b(?:Excellent|Great|Average|Poor|Bad) (?<score>\d(?:\.\d)?) Trustpilot\b/g,
  },
  // "Feefo 4.7/5"
  medichecks: {
    url: "https://www.medichecks.com/",
    platform: "feefo",
    read: "text",
    pattern: /\bFeefo (?<score>\d(?:\.\d)?) ?\/ ?5(?!\d|\.\d)/g,
  },
  // "4.9 /5 Google rating from 383 reviews"
  clinilabs: {
    url: "https://www.clinilabs.co.uk/",
    platform: "google",
    read: "text",
    pattern:
      /(?<![\d.])(?<score>\d(?:\.\d)?) ?\/ ?5 Google rating\b(?: from (?<count>\d{1,3}(?:,\d{3})+|\d+) reviews\b)?/g,
  },
};

const PLATFORM_NAMES: Readonly<Record<Platform, string>> = {
  trustpilot: "Trustpilot",
  feefo: "Feefo",
  google: "Google",
};

export type Reading =
  | { ok: true; rating: number; count: number | null }
  | { ok: false; reason: string };

/** The page without the parts a visitor never sees, tags kept. */
const shownMarkup = (html: string): string =>
  decodeEntities(
    html
      .replace(/<!--[\s\S]*?-->/g, " ")
      .replace(/<(script|style|noscript|template)\b[\s\S]*?<\/\1\s*>/gi, " "),
  );

/** Reads the one overall score a provider states on its page, or says why not. */
export function readStatedRating(
  html: string,
  page: Pick<RatingPage, "platform" | "read" | "pattern">,
): Reading {
  const source =
    page.read === "text"
      ? htmlToText(html).replace(/\s+/g, " ")
      : shownMarkup(html);
  const found = new Map<string, { rating: number; count: number | null }>();
  for (const { groups } of source.matchAll(page.pattern)) {
    const rating = Number(groups?.["score"]);
    const stated = groups?.["count"];
    const count = stated ? Number(stated.replaceAll(",", "")) : null;
    found.set(`${rating} ${count}`, { rating, count });
  }
  const [reading, ...others] = [...found.values()];
  const platform = PLATFORM_NAMES[page.platform];
  if (!reading)
    return {
      ok: false,
      reason: `the page no longer states a score with the name ${platform} where it did`,
    };
  if (others.length > 0)
    return {
      ok: false,
      reason: `the page states more than one ${platform} score`,
    };
  if (!(reading.rating >= 1 && reading.rating <= 5))
    return { ok: false, reason: "the stated score is not between 1 and 5" };
  // "From 0 reviews" is not a number of reviews to show beside a score.
  return { ok: true, rating: reading.rating, count: reading.count || null };
}
