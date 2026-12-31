import type { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { providerAccreditationsQuery } from "@/hooks/queries/useProviderAccreditations";
import { soldOutTestsQuery } from "@/hooks/queries/useSoldOutTests";
import type { ProviderAccreditation } from "@/lib/provider-accreditation";

interface TestProvidersProps {
  children?: ReactNode;
  /** The accreditation record the page has read. None by default. */
  accreditations?: readonly ProviderAccreditation[];
  /** The ids of the sold-out tests. None by default. */
  soldOut?: readonly string[];
}

/** A query client that already holds the two reads every public page makes. */
export function seededQueryClient({
  accreditations = [],
  soldOut = [],
}: Pick<TestProvidersProps, "accreditations" | "soldOut"> = {}): QueryClient {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false, gcTime: 0 } },
  });
  // Seeded, so a card under test never asks the live database for them.
  queryClient.setQueryData(providerAccreditationsQuery.queryKey, [
    ...accreditations,
  ]);
  queryClient.setQueryData(soldOutTestsQuery.queryKey, [...soldOut]);
  return queryClient;
}

/**
 * Test harness providing React Query context. Router context is not mounted:
 * unit tests render components in isolation and stub router-compat hooks where
 * a component actually reads location or search params.
 */
export function TestProviders({
  children,
  accreditations,
  soldOut,
}: TestProvidersProps) {
  return (
    <QueryClientProvider
      client={seededQueryClient({ accreditations, soldOut })}
    >
      {children}
    </QueryClientProvider>
  );
}
