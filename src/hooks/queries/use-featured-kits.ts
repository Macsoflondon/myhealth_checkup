import { useQuery } from "@tanstack/react-query";
import { getFeaturedKits } from "@/services/featured-kits";

/** The featured partner's listed tests for these page slugs, keyed by slug. */
export const useFeaturedKits = (slugs: readonly string[]) =>
  useQuery({
    queryKey: ["featured-kits", [...slugs].sort()],
    queryFn: () => getFeaturedKits(slugs),
    staleTime: 10 * 60 * 1000,
  });
