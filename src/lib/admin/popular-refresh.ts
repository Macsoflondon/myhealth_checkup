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
        ? `${provider}: ${tests.join(", ")}`
        : `${provider}: ${matched} labelled`,
    )
    .join(" • ");
}
