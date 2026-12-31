import {
  formatCheckedDate,
  formatReviewCount,
} from "@/lib/provider-rating-lookup";
import type { LiveProviderRating } from "@/services/provider-ratings-service";

/**
 * Title of a provider page, before the brand is added (withBrand in
 * route-head.ts). It names what the page holds: the provider's tests and
 * their prices. The site holds no reviews of its own, so the title does not
 * promise any.
 */
export const providerPageTitle = (providerName: string): string =>
  `${providerName} tests and prices`;

/**
 * Meta description of a provider page. A rating never appears without its
 * source and the date it was checked, and the text stays within the 160
 * characters search results show, so neither can be cut off. It says nothing
 * about what a provider holds: the page shows that from the record, and only
 * for a provider the record shows.
 */
export function providerPageDescription(
  providerName: string,
  rating: LiveProviderRating | null,
): string {
  if (!rating)
    return `${providerName} private health tests compared. See each test with its price, collection fee, sample options and result time.`;
  return `${providerName} private health tests compared: prices, sample options, result times. Rated ${rating.rating.toFixed(1)}/5 from ${formatReviewCount(rating.reviewCount)} Trustpilot reviews, checked ${formatCheckedDate(rating.checkedAt)}.`;
}
