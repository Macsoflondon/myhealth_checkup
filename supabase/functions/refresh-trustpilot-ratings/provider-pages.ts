// Which page of its own website each provider states its overall review score
// on, which platform it names there, and how that one statement is read. Pure:
// no network, no Deno.
//
// A score is taken only when the page links, in the same block as the score, to
// the provider's own listing on that platform. The listing itself is never
// asked for: the link is stored so that a visitor can check the score there.
// Nothing is estimated, and star pictures, single reviews and product ratings
// are never read.
//
// Checked on 02/01/2027. No entry for medical-diagnosis,
// london-medical-laboratory, london-health-company, randox or
// sports-blood-tests: none of their homepages shows an overall score with the
// platform it comes from.
import {
  listingAddress,
  type Platform,
  REVIEW_PLATFORMS,
} from "../_shared/review-scores.ts";
import { readPage } from "./page-text.ts";

interface RatingPage {
  url: string;
  platform: Platform;
  /** The provider's own listing, as listingAddress() writes it. */
  listing: RegExp;
  /** Group "score", and group "count" where the provider states a number. */
  pattern: RegExp;
}

export const PROVIDER_PAGES: Readonly<Record<string, RatingPage>> = {
  // A link that reads "Rated Excellent · 4.5 out of 5". Its Trustpilot listing
  // is under lolahealth.co.
  "lola-health": {
    url: "https://lolahealth.com/",
    platform: "trustpilot",
    listing: /^https:\/\/[a-z]+\.trustpilot\.com\/review\/lolahealth\.com?$/,
    pattern: /\bRated [A-Z][a-z]+ · (?<score>\d(?:\.\d)?) out of 5(?!\d|\.\d)/g,
  },
  // A link that reads "Excellent 4.8 Trustpilot".
  "goodbody-clinic": {
    url: "https://goodbodyclinic.com/",
    platform: "trustpilot",
    listing:
      /^https:\/\/[a-z]+\.trustpilot\.com\/review\/(?:www\.)?goodbodyclinic\.com$/,
    pattern:
      /\b(?:Excellent|Great|Average|Poor|Bad) (?<score>\d(?:\.\d)?) Trustpilot\b/g,
  },
  // "Feefo 4.7/5", which links to a page of its own website. The homepage links
  // to its Feefo listing elsewhere, beside no score.
  medichecks: {
    url: "https://www.medichecks.com/",
    platform: "feefo",
    listing:
      /^https:\/\/www\.feefo\.com\/(?:[a-z]{2}-[A-Z]{2}\/)?reviews\/medichecks$/,
    pattern: /\bFeefo (?<score>\d(?:\.\d)?) ?\/ ?5(?!\d|\.\d)/g,
  },
  // "4.9 /5 Google rating from 383 reviews", which links to a share.google
  // address. That does not show which page it opens, so it is not accepted.
  clinilabs: {
    url: "https://www.clinilabs.co.uk/",
    platform: "google",
    listing:
      /^https:\/\/(?:www|maps)\.google\.(?:com|co\.uk)\/maps\/place\/clinilabs(?![a-z])/i,
    pattern:
      /(?<![\d.])(?<score>\d(?:\.\d)?) ?\/ ?5 Google rating\b(?: from (?<count>\d{1,3}(?:,\d{3})+|\d+) reviews\b)?/g,
  },
};

export type Reading =
  | { ok: true; rating: number; count: number | null; listing: string }
  | {
      ok: false;
      status: "score_not_found" | "no_listing_link";
      reason: string;
    };

const notFound = (reason: string): Reading => ({
  ok: false,
  status: "score_not_found",
  reason,
});

/** Reads the one overall score a provider states on its page, or says why not. */
export function readStatedRating(
  html: string,
  { url, platform, listing, pattern }: RatingPage,
): Reading {
  const page = readPage(html);
  const { name } = REVIEW_PLATFORMS[platform];
  const scores = new Map<string, { rating: number; count: number | null }>();
  const linked: string[] = [];
  let listed: string | null = null;
  for (const { 0: words, index, groups } of page.text.matchAll(pattern)) {
    const rating = Number(groups?.["score"]);
    const stated = groups?.["count"];
    const count = stated ? Number(stated.replaceAll(",", "")) : null;
    scores.set(`${rating} ${count}`, { rating, count });
    for (const href of page.linksWith(index, index + words.length)) {
      if (!URL.canParse(href, url)) continue;
      const link = new URL(href, url);
      const address = listingAddress(platform, link.href);
      if (address && listing.test(address)) listed ??= address;
      linked.push(link.hostname);
    }
  }
  const [reading, ...others] = [...scores.values()];
  if (!reading)
    return notFound(
      `the page no longer states a score with the name ${name} where it did`,
    );
  if (others.length > 0)
    return notFound(`the page states more than one ${name} score`);
  if (!(reading.rating >= 1 && reading.rating <= 5))
    return notFound("the stated score is not between 1 and 5");
  if (!listed)
    return {
      ok: false,
      status: "no_listing_link",
      reason: linked[0]
        ? `the link beside the score goes to ${linked[0]}, which does not show that it is the provider's own ${name} listing`
        : `the page has no link beside the score to the provider's own ${name} listing`,
    };
  // "From 0 reviews" is not a number of reviews to show beside a score.
  return {
    ok: true,
    rating: reading.rating,
    count: reading.count || null,
    listing: listed,
  };
}
