import { supabase } from "@/integrations/supabase/client";

/**
 * How long a stored rating is shown. Ratings are checked every six hours, so one
 * that is two months old has failed about 240 checks in a row, and past this
 * point we can no longer say the provider still states it. Every place that
 * shows a rating reads it through this file.
 */
export const MAX_RATING_AGE_DAYS = 60;

/** The review platforms a provider can name, and how each is written. */
const PLATFORM_NAMES: Readonly<Record<string, string>> = {
  trustpilot: "Trustpilot",
  feefo: "Feefo",
  google: "Google",
};

/**
 * The overall review score a provider states on its own website, recent enough
 * to show. Scores from different platforms are not comparable: never sort,
 * rank, filter or badge by them.
 */
export interface ProviderStatedRating {
  providerId: string;
  /** The review platform the provider names beside its score. */
  platform: string;
  /** The page of the provider's own website that states it. */
  sourceUrl: string;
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
  rating: number | null;
  review_count: number | null;
  checked_at: string | null;
}

/**
 * Rows that are not a provider's own statement, name no known platform or page,
 * hold no score, or have no recent check are dropped, never estimated.
 */
export function toLiveRatings(
  rows: readonly ProviderRatingRow[],
  now: number = Date.now(),
): ProviderStatedRating[] {
  return rows.flatMap((r) => {
    const age = r.checked_at === null ? NaN : now - Date.parse(r.checked_at);
    const rating = r.rating === null ? NaN : Number(r.rating);
    const platform = PLATFORM_NAMES[r.source ?? ""];
    if (
      r.is_provider_stated !== true ||
      !platform ||
      !r.source_url ||
      r.checked_at === null ||
      !(age <= MAX_RATING_AGE_DAYS * 86_400_000) ||
      !(rating >= 1 && rating <= 5)
    ) {
      return [];
    }
    return [
      {
        providerId: r.provider_id,
        platform,
        sourceUrl: r.source_url,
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
    // Typed here: the generated types gain is_provider_stated only once the
    // database change is live.
    .select<string, ProviderRatingRow>(
      "provider_id, is_provider_stated, source, source_url, rating, review_count, checked_at",
    );
  if (error) throw error;
  return toLiveRatings(data);
}
