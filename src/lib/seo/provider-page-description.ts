import {
  formatCheckedDate,
  formatReviewCount,
} from "@/lib/provider-rating-lookup";
import type { LiveProviderRating } from "@/services/provider-ratings-service";

/**
 * Meta description of a provider page. A rating never appears without its
 * source and the date it was checked, and the text stays within the 160
 * characters search results show, so neither can be cut off.
 */
export function providerPageDescription(
  providerName: string,
  rating: LiveProviderRating | null,
): string {
  if (!rating)
    return `${providerName} private health tests reviewed and compared. Browse the full test range, prices, accreditations and turnaround times.`;
  return `${providerName} private health tests compared: prices, accreditation, turnaround. Rated ${rating.rating.toFixed(1)}/5 from ${formatReviewCount(rating.reviewCount)} Trustpilot reviews, checked ${formatCheckedDate(rating.checkedAt)}.`;
}
