import { useQuery } from "@tanstack/react-query";
import { getFeaturedKitPrices } from "@/services/featured-kit-prices";

/** Live prices of the featured partner's tests, keyed by page slug. */
export const useFeaturedKitPrices = () =>
  useQuery({
    queryKey: ["featured-kit-prices"],
    queryFn: getFeaturedKitPrices,
    staleTime: 10 * 60 * 1000,
  });
