import { supabase } from "@/integrations/supabase/client";

/**
 * How long a stored rating is shown. Ratings are refreshed daily, so one that is
 * two months old has failed about sixty checks in a row. The score of a provider
 * with thousands of reviews moves slowly, but past this point we can no longer
 * vouch for it. Every place that shows a rating reads it through this file.
 */
export const MAX_RATING_AGE_DAYS = 60;

/** A provider star rating from public.provider_ratings, recent enough to show. */
export interface LiveProviderRating {
  providerId: string;
  source: string | null;
  sourceUrl: string | null;
  rating: number;
  reviewCount: number;
  /** When the source last gave this rating. Shown wherever the rating is. */
  checkedAt: string;
}

interface ProviderRatingRow {
  provider_id: string;
  source: string | null;
  source_url: string | null;
  rating: number | null;
  review_count: number | null;
  checked_at: string | null;
}

/**
 * Rows with no rating, no reviews, no check date or a check that is too old are
 * dropped, never estimated.
 */
export function toLiveRatings(
  rows: ProviderRatingRow[],
  now: number = Date.now(),
): LiveProviderRating[] {
  return rows.flatMap((r) => {
    const age = r.checked_at === null ? NaN : now - Date.parse(r.checked_at);
    if (r.checked_at === null || !(age <= MAX_RATING_AGE_DAYS * 86_400_000)) {
      return [];
    }
    const rating = r.rating === null ? NaN : Number(r.rating);
    const reviewCount = r.review_count === null ? NaN : Number(r.review_count);
    if (
      !Number.isFinite(rating) ||
      !Number.isFinite(reviewCount) ||
      reviewCount <= 0
    ) {
      return [];
    }
    return [
      {
        providerId: r.provider_id,
        source: r.source,
        sourceUrl: r.source_url,
        rating,
        reviewCount,
        checkedAt: r.checked_at,
      },
    ];
  });
}

export async function fetchProviderRatings(): Promise<LiveProviderRating[]> {
  const { data, error } = await supabase
    .from("provider_ratings")
    .select(
      "provider_id, source, source_url, rating, review_count, checked_at",
    );
  if (error) throw error;
  return toLiveRatings(data ?? []);
}
