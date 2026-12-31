import type { QueryClient } from "@tanstack/react-query";
import { providerAccreditationsQuery } from "@/hooks/queries/useProviderAccreditations";
import { soldOutTestsQuery } from "@/hooks/queries/useSoldOutTests";
import { isTrackingFreePath } from "@/lib/security-headers";

/**
 * The two reads every public page needs before it renders: the accreditation
 * record and the list of sold-out tests. Cards, tables and test pages show
 * both, so the root route reads them once and the server HTML carries what
 * the hydrated page shows. A failed read leaves the page without badges or
 * sold-out marks, never with a guess, and marks the render as degraded
 * (src/router.tsx) so the page cache does not keep it. Admin and account
 * pages show neither and read nothing.
 */
export async function prefetchPublicPageFacts(
  queryClient: QueryClient,
  pathname: string,
): Promise<void> {
  if (isTrackingFreePath(pathname)) return;
  await Promise.all([
    queryClient.prefetchQuery(providerAccreditationsQuery),
    queryClient.prefetchQuery(soldOutTestsQuery),
  ]);
}
