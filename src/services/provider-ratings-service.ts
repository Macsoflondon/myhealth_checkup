import { supabase } from "@/integrations/supabase/client";
import {
  listingAddress,
  MAX_SCORE_AGE_DAYS,
  REVIEW_PLATFORMS,
} from "../../supabase/functions/_shared/review-scores";

/**
 * The overall review score a provider states on its own website, recent enough
 * to show. Every place that shows one reads it through this file. Scores from different platforms are not comparable: never sort,
 * rank, filter or badge by them.
 */
export interface ProviderStatedRating {
  providerId: string;
  /** The review platform the provider names beside its score. */
  platform: string;
  /** The page of the provider's own website that states it. */
  sourceUrl: string;
  /** The provider's listing on the platform, as linked beside the score. */
  listingUrl: string;
  rating: number;
  /** Null when the provider does not state how many reviews it has. */
  reviewCount: number | null;
  /** When the provider's page last stated this score. Shown with the rating. */
  checkedAt: string;
}

interface ProviderRatingRow {
  provider_id: string;
  is_provider_stated: boolean;
  source: string | null;
  source_url: string | null;
  listing_url: string | null;
  rating: number | null;
  review_count: number | null;
  checked_at: string | null;
}

/**
 * Rows that are not a provider's own statement, name no known platform or page,
 * have no listing on that platform, hold no score, or have no recent check are
 * dropped, never estimated.
 */
export function toLiveRatings(
  rows: readonly ProviderRatingRow[],
  now: number = Date.now(),
): ProviderStatedRating[] {
  return rows.flatMap((r) => {
    const age = r.checked_at === null ? NaN : now - Date.parse(r.checked_at);
    const rating = r.rating === null ? NaN : Number(r.rating);
    const platform = Object.entries(REVIEW_PLATFORMS).find(
      ([id]) => id === r.source,
    )?.[1].name;
    const listingUrl = listingAddress(r.source ?? "", r.listing_url);
    if (
      r.is_provider_stated !== true ||
      !platform ||
      !r.source_url ||
      !listingUrl ||
      r.checked_at === null ||
      !(age <= MAX_SCORE_AGE_DAYS * 86_400_000) ||
      !(rating >= 1 && rating <= 5)
    ) {
      return [];
    }
    return [
      {
        providerId: r.provider_id,
        platform,
        sourceUrl: r.source_url,
        listingUrl,
        rating,
        reviewCount: r.review_count || null,
        checkedAt: r.checked_at,
      },
    ];
  });
}

export async function fetchProviderRatings(): Promise<ProviderStatedRating[]> {
  const { data, error } = await supabase
    .from("provider_ratings")
    // Typed here: the generated types gain listing_url only once the
    // database change is live.
    .select<string, ProviderRatingRow>(
      "provider_id, is_provider_stated, source, source_url, listing_url, rating, review_count, checked_at",
    );
  if (error) throw error;
  return toLiveRatings(data);
}
