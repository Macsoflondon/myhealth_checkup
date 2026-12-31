import { useMemo } from "react";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { fetchProviderAccreditations } from "@/services/provider-accreditation-service";
import {
  accreditationBadges,
  accreditationCounts,
  accreditationDetails,
  accreditationsFor,
  type AccreditationBadge,
  type AccreditationCounts,
  type AccreditationDetail,
  type ProviderAccreditation,
} from "@/lib/provider-accreditation";

/**
 * The one read of the accreditation record. The root route prefetches it, so
 * the server-rendered page carries the same badges as the hydrated one.
 */
export const providerAccreditationsQuery = queryOptions({
  queryKey: ["provider-accreditations"] as const,
  queryFn: fetchProviderAccreditations,
  staleTime: 10 * 60 * 1000,
});

export interface ProviderAccreditationLookup {
  /** The shown rows of every provider. Empty until the record is read. */
  record: readonly ProviderAccreditation[];
  /** Short badges for a card or a table cell. */
  badgesFor: (providerId: string | null | undefined) => AccreditationBadge[];
  /** The detail lines for a dialog, a test page or a provider page. */
  detailsFor: (providerId: string | null | undefined) => AccreditationDetail[];
  /** How many providers the record shows with each badge. */
  counts: AccreditationCounts;
  isLoading: boolean;
}

/**
 * Every surface that says anything about UKAS, ISO 15189 or the CQC reads it
 * here. While the record is loading, or when the read failed, every lookup is
 * empty and the surface shows nothing.
 */
export function useProviderAccreditations(): ProviderAccreditationLookup {
  const { data, isLoading } = useQuery(providerAccreditationsQuery);
  return useMemo(() => {
    const record = data ?? [];
    return {
      record,
      badgesFor: (providerId) =>
        accreditationBadges(accreditationsFor(record, providerId)),
      detailsFor: (providerId) =>
        accreditationDetails(accreditationsFor(record, providerId)),
      counts: accreditationCounts(record),
      isLoading,
    };
  }, [data, isLoading]);
}
