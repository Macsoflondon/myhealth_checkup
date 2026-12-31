import { providerName } from "@/lib/os/format";

/** Answer of the scrape-popular-tests function. */
export interface PopularRefreshResponse {
  success?: boolean;
  providers?: { provider: string; matched: number; tests?: string[] }[];
}

/** One line for the Price sync tab: which tests now carry the label. */
export function describePopularRefresh(
  response: PopularRefreshResponse | null | undefined,
): string {
  const providers = response?.providers ?? [];
  if (providers.length === 0) return "No provider was refreshed.";
  return providers
    .map(({ provider, matched, tests }) =>
      tests?.length
        ? `${providerName(provider)}: ${tests.join(", ")}`
        : `${providerName(provider)}: ${matched} labelled`,
    )
    .join(" • ");
}
