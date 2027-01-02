/**
 * The rules for the review scores providers state on their own websites. The
 * refresh function, the site and the review scores policy all read this file, so
 * the policy can only describe what the code does.
 */

/**
 * Hours between two checks of a provider's page. The cron job
 * refresh-provider-ratings sets the real interval; review-scores-policy.test.tsx
 * fails when the two differ.
 */
export const SCORE_CHECK_HOURS = 6;

/**
 * Days a score may stay after its last successful check. The public read rule on
 * provider_ratings holds the same number; the same test compares them.
 */
export const MAX_SCORE_AGE_DAYS = 60;

export type Platform = "trustpilot" | "feefo" | "google";

interface ReviewPlatform {
  /** As written beside a score. */
  name: string;
  /**
   * Addresses of one organisation's review listing. A short address that could
   * open any page (share.google) is not one: it does not show where it leads.
   */
  listing: RegExp;
}

/** provider_ratings_listing_check in the database holds the same addresses. */
export const REVIEW_PLATFORMS: Readonly<Record<Platform, ReviewPlatform>> = {
  trustpilot: {
    name: "Trustpilot",
    listing: /^https:\/\/([a-z]{2,3}\.)?trustpilot\.com\/review\/[^/]+$/,
  },
  feefo: {
    name: "Feefo",
    listing:
      /^https:\/\/(www\.)?feefo\.com\/([a-z]{2}-[A-Z]{2}\/)?reviews\/[^/]+$/,
  },
  google: {
    name: "Google",
    listing:
      /^https:\/\/((www\.|maps\.)?google\.(com|co\.uk)\/maps\/place\/[^/]+.*|maps\.app\.goo\.gl\/[^/]+|g\.page\/[^/]+.*)$/,
  },
};

const isPlatform = (value: string): value is Platform =>
  Object.hasOwn(REVIEW_PLATFORMS, value);

/**
 * The address of a review listing on the platform, without tracking parts, or
 * null when the link goes anywhere else.
 */
export function listingAddress(
  platform: string,
  href: string | null,
): string | null {
  if (!href || !isPlatform(platform) || !URL.canParse(href)) return null;
  const { origin, pathname } = new URL(href);
  const address = `${origin}${pathname.replace(/\/+$/, "")}`;
  return REVIEW_PLATFORMS[platform].listing.test(address) ? address : null;
}
