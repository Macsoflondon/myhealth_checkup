import { useMemo } from "react";
import { useQuery } from "@tanstack/react-query";
import { fetchProviderRatings } from "@/services/provider-ratings-service";
import {
  createProviderRatingLookup,
  type ProviderRatingLookup,
} from "@/lib/provider-rating-lookup";

export const PROVIDER_RATINGS_QUERY_KEY = ["provider-ratings"] as const;

/**
 * Provider-stated ratings from public.provider_ratings. The lookup returns null
 * while loading or when a provider states no score; callers render nothing in
 * that case.
 */
export function useProviderRatings(): {
  getRating: ProviderRatingLookup;
  isLoading: boolean;
} {
  const { data, isLoading } = useQuery({
    queryKey: PROVIDER_RATINGS_QUERY_KEY,
    queryFn: fetchProviderRatings,
    staleTime: 60 * 60 * 1000,
  });
  const getRating = useMemo(
    () => createProviderRatingLookup(data ?? []),
    [data],
  );
  return { getRating, isLoading };
}
