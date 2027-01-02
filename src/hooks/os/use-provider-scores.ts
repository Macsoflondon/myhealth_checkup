import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  fetchProviderScores,
  setProviderScoreHidden,
} from "@/api/supabase/provider-scores.api";
import { PROVIDER_RATINGS_QUERY_KEY } from "@/hooks/queries/useProviderRatings";

const KEY = ["control", "provider-scores"] as const;
const MINUTE = 60_000;

export const useProviderScores = () =>
  useQuery({
    queryKey: KEY,
    queryFn: fetchProviderScores,
    staleTime: MINUTE,
    refetchOnWindowFocus: true,
  });

export function useSetProviderScoreHidden() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: setProviderScoreHidden,
    onSettled: () =>
      Promise.all(
        [KEY, PROVIDER_RATINGS_QUERY_KEY].map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      ),
  });
}
